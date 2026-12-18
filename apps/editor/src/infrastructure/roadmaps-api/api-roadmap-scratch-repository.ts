import {
  type MatchOrAddTagRequest,
  type RoadmapResponse,
  type SaveAndPublishRoadmapRequest,
  type SaveRoadmapRequest,
  zGetRoadmapScratchResponse,
  zRoadmapResponse,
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
  ReadScratchOutcome,
  ResolvedTagMatch,
  ResolveTagsOutcome,
  RoadmapScratchRepository,
  SaveScratchInput,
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
import { createUuid7 } from "./uuid7"

interface ApiRoadmapScratchRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose scratches it reads and writes, for good. */
  tenantSlug: string
  /** Per-tenant reader of revisions recorded by `ApiRoadmapRepository.listRoadmapItems`. */
  itemsRevisions: RoadmapItemsRevisionReader
  /** Notified with each answered `RoadmapResponse` from `saveScratch` (STY-185 D9). */
  onRoadmapResponse?: ((response: RoadmapResponse) => void) | undefined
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
  readonly #onRoadmapResponse: ((response: RoadmapResponse) => void) | undefined

  constructor({
    http,
    tenantSlug,
    itemsRevisions,
    onRoadmapResponse,
  }: ApiRoadmapScratchRepositoryOptions) {
    this.#http = http
    this.#tenantPath = `/tenants/${encodeURIComponent(tenantSlug)}`
    this.#itemsRevisions = itemsRevisions
    this.#onRoadmapResponse = onRoadmapResponse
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
    if (input.scratchVersion.trim() === "") {
      throw new AppError("unknown", {
        message: "Saving a scratch requires a non-blank scratchVersion",
      })
    }
    const body: SaveRoadmapRequest | SaveAndPublishRoadmapRequest =
      input.mode === "save"
        ? { scratchVersion: input.scratchVersion, republishIfPublished: true }
        : { scratchVersion: input.scratchVersion }
    try {
      const saved = await sendReplayingOnce((idempotencyKey) =>
        this.#http.post(
          `${this.#roadmapPath(roadmap)}/${input.mode}`,
          zRoadmapResponse,
          { body, idempotencyKey },
        ),
      )
      if (!saved.answered) return { status: "unconfirmed" }
      this.#onRoadmapResponse?.(saved.answer)
      const isPublished = saved.answer.publication !== null
      if (input.mode === "save-and-publish" && !isPublished) {
        return { status: "unconfirmed" }
      }
      return { status: "saved", public: isPublished }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "scratch.version_conflict") {
          return { status: "version-conflict" }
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
  }
}
