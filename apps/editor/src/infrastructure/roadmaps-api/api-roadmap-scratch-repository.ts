import {
  type MatchOrAddTagRequest,
  type PublishRoadmapRequest,
  type SaveAndPublishRoadmapRequest,
  type SaveRoadmapRequest,
  zGetRoadmapScratchResponse,
  zRoadmapResponse,
  zRoadmapsResponse,
  zRoadmapScratchDeletedResponse,
  zRoadmapScratchResponse,
  zRoadmapTagResponse,
} from "@roadmaps/api-types"

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { collapseTagName, tagNameKey } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type {
  DiscardScratchGuard,
  DiscardScratchOutcome,
  PublishSnapshotInput,
  PublishSnapshotOutcome,
  ReadScratchOutcome,
  ResolvedTagMatch,
  ResolveTagsOutcome,
  RoadmapScratchRepository,
  SaveDraftInput,
  SaveScratchInput,
  SaveScratchMode,
  SaveScratchOutcome,
  TagResolutionRequest,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import type { ApiHttpClient } from "./api-http-client"
import type { RoadmapItemsRevisionReader } from "./roadmap-items-revisions"
import { privateScratchWrite, saveRefusalWrite } from "./roadmap-scratch"
import { hydrateScratch } from "./roadmap-scratch-hydration"
import { refusedSave } from "./save-refusals"
import { sendReplayingOnce } from "./send-replaying-once"
import { toRoadmap } from "./to-roadmap"
import { createUuid7 } from "./uuid7"

interface ApiRoadmapScratchRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose scratches it reads and writes, for good. */
  tenantSlug: string
  /** Per-tenant reader of revisions recorded by `ApiRoadmapRepository.listRoadmapItems`. */
  itemsRevisions: RoadmapItemsRevisionReader
}

/** Whether `error` is a non-retryable validation or payload-size refusal (`400`/`413`/`422`). */
function isInvalidScratchWrite(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  if (error.code === "request.invalid") return true
  return (
    error.code === undefined &&
    (error.status === 400 || error.status === 413 || error.status === 422)
  )
}

/** Trims a save note and drops blank-only values so the API never receives an empty note (STY-187 D10). */
function normaliseSaveNote(
  note: string | null | undefined,
): string | undefined {
  const trimmed = note?.trim()
  return trimmed !== undefined && trimmed !== "" ? trimmed : undefined
}

/**
 * One tenant's private server scratches and scratch-backed saves on the API (STY-225,
 * STY-226, STY-220, STY-221, STY-186 D2, D9, D16): reads (`GET …/scratch`), private
 * writes (`PUT …/scratch` with `expectedVersion` and private `newTags`, never calling
 * `POST /tags` or replaying on network failure), discards (`DELETE …/scratch`, versioned
 * query or explicit unconditional recovery), active pending-tag resolution (`POST /tags`,
 * Save time only) and single-replay saves (`POST …/save` and `POST …/save-and-publish`).
 * Each roadmap is named by the API's UUID (`Roadmap.itemsLocation`).
 */
export class ApiRoadmapScratchRepository implements RoadmapScratchRepository {
  readonly #http: ApiHttpClient
  /** The tenant's own path, its slug one encoded segment. */
  readonly #tenantPath: string
  readonly #itemsRevisions: RoadmapItemsRevisionReader

  constructor({
    http,
    tenantSlug,
    itemsRevisions,
  }: ApiRoadmapScratchRepositoryOptions) {
    this.#http = http
    this.#tenantPath = `/tenants/${encodeURIComponent(tenantSlug)}`
    this.#itemsRevisions = itemsRevisions
  }

  itemsRevision(roadmap: Pick<Roadmap, "itemsLocation">): number | undefined {
    return this.#itemsRevisions.get(roadmap.itemsLocation)
  }

  async readScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    items: readonly RoadmapItem[],
    { signal }: RepositoryReadOptions = {},
  ): Promise<ReadScratchOutcome> {
    try {
      const { scratch } = await this.#http.get(
        this.#scratchPath(roadmap),
        zGetRoadmapScratchResponse,
        { signal },
      )
      if (scratch === null) return { status: "absent" }
      if (
        !Number.isSafeInteger(scratch.baseRevision) ||
        scratch.baseRevision < 1
      ) {
        throw new AppError("invalid-response", {
          message:
            "Roadmaps API returned a scratch with an invalid baseRevision",
        })
      }
      return hydrateScratch(scratch, items)
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "scratch.unreadable") {
          return { status: "unreadable" }
        }
        if (error.code === "request.not_found") {
          return { status: "not-found" }
        }
      }
      throw error
    }
  }

  async writeScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: WriteScratchInput,
  ): Promise<WriteScratchOutcome> {
    const write = privateScratchWrite(input)
    try {
      const { version, updatedAt } = await this.#http.put(
        this.#scratchPath(roadmap),
        zRoadmapScratchResponse,
        { body: write.request },
      )
      return {
        status: "written",
        version,
        updatedAt: Date.parse(updatedAt),
        pendingTags: write.pendingTags,
        resolvedTags: write.resolvedTags,
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "scratch.version_conflict") {
          return { status: "version-conflict" }
        }
        if (error.code === "request.not_found") {
          return { status: "not-found" }
        }
      }
      if (isInvalidScratchWrite(error)) return { status: "invalid" }
      throw error
    }
  }

  async discardScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    guard: DiscardScratchGuard,
  ): Promise<DiscardScratchOutcome> {
    if (guard.mode === "versioned" && guard.expectedVersion.trim() === "") {
      throw new AppError("unknown", {
        message: "A versioned scratch discard requires an expectedVersion",
      })
    }
    try {
      await this.#http.delete(
        this.#scratchPath(roadmap),
        zRoadmapScratchDeletedResponse,
        guard.mode === "versioned"
          ? { query: { expectedVersion: guard.expectedVersion } }
          : undefined,
      )
      return { status: "discarded" }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "scratch.version_conflict") {
          return { status: "version-conflict" }
        }
        if (error.code === "request.not_found") {
          return { status: "not-found" }
        }
      }
      throw error
    }
  }

  #roadmapPath(roadmap: Pick<Roadmap, "itemsLocation">): string {
    return `${this.#tenantPath}/roadmaps/${encodeURIComponent(roadmap.itemsLocation)}`
  }

  #scratchPath(roadmap: Pick<Roadmap, "itemsLocation">): string {
    return `${this.#roadmapPath(roadmap)}/scratch`
  }

  async resolveTags(
    tags: readonly TagResolutionRequest[],
  ): Promise<ResolveTagsOutcome> {
    // Validate and deduplicate all requested names before sending any POST /tags
    // so a blank name later in the list never leaves earlier created tags unreturned.
    const seen = new Set<string>()
    const prepared: { readonly requestedId: string; readonly en: string }[] = []
    for (const entry of tags) {
      const en = collapseTagName(entry.en)
      if (en === "") {
        throw new AppError("unknown", {
          message: "A pending tag's English name is blank",
        })
      }
      const key = tagNameKey(en)
      if (seen.has(key)) continue
      seen.add(key)
      prepared.push({ requestedId: entry.id ?? createUuid7(), en })
    }

    const resolved: ResolvedTagMatch[] = []
    const retired: LocalisedText[] = []

    for (const { requestedId, en } of prepared) {
      const body: MatchOrAddTagRequest = {
        id: requestedId,
        name: { en, cy: null },
      }
      try {
        const answer = await this.#http.post(
          `${this.#tenantPath}/tags`,
          zRoadmapTagResponse,
          { body, idempotencyKey: crypto.randomUUID() },
        )
        resolved.push({
          requestedId,
          requestedEn: en,
          tag: {
            id: answer.id,
            en: answer.name.en,
            cy: answer.name.cy ?? "",
          },
        })
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "tag.retired") {
          throw error
        }
        retired.push({ en, cy: "" })
      }
    }

    return retired.length > 0
      ? { status: "retired", retired, resolved }
      : { status: "resolved", tags: resolved }
  }

  async saveScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: SaveScratchInput,
  ): Promise<SaveScratchOutcome> {
    return this.#postSave(roadmap, input.mode, input)
  }

  async saveDraft(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome> {
    return this.#postSave(roadmap, "save-draft", input)
  }

  async #postSave(
    roadmap: Pick<Roadmap, "itemsLocation">,
    mode: SaveScratchMode,
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome> {
    if (input.scratchVersion.trim() === "") {
      throw new AppError("unknown", {
        message: "Saving a scratch requires a non-blank scratchVersion",
      })
    }
    const note = normaliseSaveNote(input.note)
    const route = mode === "save-and-publish" ? "save-and-publish" : "save"
    // STY-187 D6: draft saves omit `republishIfPublished`, relying on the API default `False`.
    const body: SaveRoadmapRequest | SaveAndPublishRoadmapRequest =
      mode === "save"
        ? {
            scratchVersion: input.scratchVersion,
            republishIfPublished: true,
            ...(note !== undefined ? { note } : {}),
          }
        : {
            scratchVersion: input.scratchVersion,
            ...(note !== undefined ? { note } : {}),
          }

    const saved = await sendReplayingOnce((idempotencyKey) =>
      this.#http.post(
        `${this.#roadmapPath(roadmap)}/${route}`,
        zRoadmapResponse,
        { body, idempotencyKey },
      ),
    )
    if (saved.status === "unconfirmed") return { status: "unconfirmed" }
    if (saved.status === "answered") {
      const fresh = toRoadmap(saved.answer)
      if (mode === "save-and-publish" && !fresh.published) {
        return { status: "unconfirmed" }
      }
      return {
        status: "saved",
        public: fresh.published,
        roadmap: fresh,
        replayed: saved.replayed,
      }
    }

    const { error, replayed } = saved
    if (error instanceof ApiError) {
      if (error.code === "scratch.version_conflict") {
        // STY-187 D11 / STY-227 S2: a first-attempt 409 enters stale-tab recovery; a
        // replayed 409 after a lost answer may mean the first send landed and deleted
        // the scratch (STY-148), so settle as unconfirmed until Refresh.
        return replayed
          ? { status: "unconfirmed" }
          : { status: "version-conflict" }
      }
      if (error.code === "scratch.unreadable") {
        return { status: "unreadable" }
      }
      if (error.code === "request.not_found") {
        return { status: "roadmap-not-found" }
      }
      if (
        error.code === "roadmap.conflict" ||
        error.code === "roadmap.choice_not_listed"
      ) {
        const refused = refusedSave(
          error,
          input.changes,
          saveRefusalWrite(
            input.changes,
            input.pendingTags,
            input.resolvedTags,
          ),
        )
        if (refused) return refused
      }
    }
    throw error
  }

  async publishSnapshot(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: PublishSnapshotInput,
  ): Promise<PublishSnapshotOutcome> {
    if (input.snapshotId.trim() === "") {
      throw new AppError("unknown", {
        message: "Publishing a snapshot requires a non-blank snapshotId",
      })
    }
    if (
      input.expectedPublishedSnapshotId !== null &&
      input.expectedPublishedSnapshotId.trim() === ""
    ) {
      throw new AppError("unknown", {
        message:
          "Publishing a snapshot requires a null or non-blank expectedPublishedSnapshotId",
      })
    }
    const body: PublishRoadmapRequest = {
      snapshotId: input.snapshotId,
      expectedPublishedSnapshotId: input.expectedPublishedSnapshotId,
    }
    const sent = await sendReplayingOnce((idempotencyKey) =>
      this.#http.post(
        `${this.#roadmapPath(roadmap)}/publish`,
        zRoadmapResponse,
        { body, idempotencyKey },
      ),
    )
    if (sent.status === "unconfirmed") return { status: "unconfirmed" }
    if (sent.status === "answered") {
      const fresh = toRoadmap(sent.answer)
      if (fresh.draftStatus?.publication?.snapshotId !== input.snapshotId) {
        return { status: "unconfirmed" }
      }
      return {
        status: "published",
        roadmap: fresh,
        replayed: sent.replayed,
      }
    }

    const { error } = sent
    if (error instanceof ApiError) {
      if (error.code === "roadmap.publication_conflict") {
        return this.#readChangedRoadmap(roadmap.itemsLocation)
      }
      if (error.code === "roadmap.snapshot_unreadable") {
        return { status: "snapshot-unreadable" }
      }
      if (error.code === "request.not_found") {
        return { status: "roadmap-not-found" }
      }
    }
    throw error
  }

  /** Reads the tenant's roadmaps once after `409 roadmap.publication_conflict` (STY-185 D9). */
  async #readChangedRoadmap(
    roadmapUuid: string,
  ): Promise<
    | { readonly status: "changed"; readonly roadmap: Roadmap }
    | { readonly status: "roadmap-not-found" }
  > {
    const { roadmaps } = await this.#http.get(
      `${this.#tenantPath}/roadmaps`,
      zRoadmapsResponse,
    )
    const found = roadmaps.find(({ id }) => id === roadmapUuid)
    return found === undefined
      ? { status: "roadmap-not-found" }
      : { status: "changed", roadmap: toRoadmap(found) }
  }
}
