import {
  type MatchOrAddTagRequest,
  type RoadmapScratchPayloadResponse,
  type SaveAndPublishRoadmapRequest,
  type SaveRoadmapRequest,
  type StoredRoadmapScratchResponse,
  zGetRoadmapScratchResponse,
  zRoadmapResponse,
  zRoadmapScratchDeletedResponse,
  zRoadmapScratchResponse,
  zRoadmapTagResponse,
  zRoadmapsResponse,
} from "@roadmaps/api-types"

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { tagNameKey } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type {
  CheckPrivateEditsOutcome,
  DiscardScratchGuard,
  DiscardScratchOutcome,
  PublishSnapshotInput,
  PublishSnapshotOutcome,
  ReadScratchOutcome,
  ResolvedTagMatch,
  ResolveTagsOutcome,
  RoadmapScratchRepository,
  SaveDraftInput,
  SaveScratchOutcome,
  TagResolutionRequest,
  UnpublishRoadmapOutcome,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"
import { collapseWhiteSpace, isVisibleText } from "@/lib/text"

import { ApiError } from "./api-error"
import type { ApiHttpClient } from "./api-http-client"
import { sendPinnedPublish, sendUnpublish } from "./publish-snapshot"
import type { RoadmapItemsRevisionReader } from "./roadmap-items-revisions"
import { privateScratchWrite, saveRefusalWrite } from "./roadmap-scratch"
import { hydrateScratch } from "./roadmap-scratch-hydration"
import { refusedSave } from "./save-refusals"
import { sendReplayingOnce } from "./send-replaying-once"
import {
  createTenantApiContext,
  roadmapPath,
  type TenantApiContext,
} from "./tenant-api-context"
import { toRoadmap } from "./to-roadmap"
import { createUuid7 } from "./uuid7"

interface ApiRoadmapScratchRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose scratches it reads and writes, for good. */
  tenantSlug: string
  /** Per-tenant reader of revisions recorded by `ApiRoadmapRepository.listRoadmapItems`. */
  itemsRevisions: RoadmapItemsRevisionReader
}

type FetchStoredScratchResult =
  | {
      readonly status: "stored"
      readonly scratch: StoredRoadmapScratchResponse
    }
  | { readonly status: "absent" | "unreadable" | "not-found" }

/** Path to the caller's private scratch resource for `roadmap`. */
function scratchPath(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
): string {
  return `${roadmapPath(context, roadmap.itemsLocation)}/scratch`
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

/** Whether a stored scratch payload carries any roadmap, item, order, removal or tag edit. */
function hasStoredScratchChanges(
  payload: RoadmapScratchPayloadResponse,
): boolean {
  if (
    payload.items.length > 0 ||
    payload.newItems.length > 0 ||
    payload.orders.length > 0 ||
    payload.removals.length > 0 ||
    payload.newTags.length > 0
  ) {
    return true
  }
  return Object.values(payload.roadmap).some((value) => value !== null)
}

/** Maps scratch mutation refusals shared by `PUT` and `DELETE …/scratch`. */
function scratchMutationRefusal(
  error: unknown,
): { readonly status: "version-conflict" | "not-found" } | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "scratch.version_conflict") {
    return { status: "version-conflict" }
  }
  if (error.code === "request.not_found") {
    return { status: "not-found" }
  }
  return null
}

/** Reads `GET …/scratch` and maps absent, unreadable and not-found outcomes. */
async function fetchStoredScratch(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
  { signal }: RepositoryReadOptions = {},
): Promise<FetchStoredScratchResult> {
  try {
    const { scratch } = await context.http.get(
      scratchPath(context, roadmap),
      zGetRoadmapScratchResponse,
      { signal },
    )
    return scratch === null
      ? { status: "absent" }
      : { status: "stored", scratch }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.code === "scratch.unreadable") return { status: "unreadable" }
    if (error.code === "request.not_found") return { status: "not-found" }
    throw error
  }
}

/**
 * Maps a `POST …/save` or `save-and-publish` refusal to its domain outcome, rethrowing
 * errors outside the save refusal contract.
 */
function settleSaveRefusal(
  error: unknown,
  replayed: boolean,
  input: SaveDraftInput,
): SaveScratchOutcome {
  if (!(error instanceof ApiError)) throw error
  if (replayed && error.kind === "forbidden") {
    // The first send may have landed before permissions changed and the API re-checked
    // rights on replay; settle as unconfirmed until Refresh rather than claiming
    // nothing landed (STY-217 security review).
    return { status: "unconfirmed" }
  }
  switch (error.code) {
    case "scratch.version_conflict":
      // STY-187 D11 / STY-227 S2: a first-attempt 409 enters stale-tab recovery; a
      // replayed 409 after a lost answer may mean the first send landed and deleted
      // the scratch (STY-148), so settle as unconfirmed until Refresh.
      return replayed
        ? { status: "unconfirmed" }
        : { status: "version-conflict" }
    case "scratch.unreadable":
      return { status: "unreadable" }
    case "roadmap.snapshot_unreadable":
      return { status: "snapshot-unreadable" }
    case "request.not_found":
      return { status: "roadmap-not-found" }
    case "roadmap.conflict":
    case "roadmap.choice_not_listed": {
      const refused = refusedSave(
        error,
        input.changes,
        saveRefusalWrite(input.changes, input.pendingTags, input.resolvedTags),
      )
      if (refused) return refused
      throw error
    }
    default:
      throw error
  }
}

/** One request for each name key, with its first ID. Throws for a name the API can't take. */
function tagRequests(
  tags: readonly TagResolutionRequest[],
): MatchOrAddTagRequest[] {
  const requests = new Map<string, MatchOrAddTagRequest>()
  for (const entry of tags) {
    const en = collapseWhiteSpace(entry.en)
    if (en === "") {
      throw new AppError("unknown", {
        message: "A pending tag's English name is blank",
      })
    }
    if (!isVisibleText(en)) {
      throw new AppError("unknown", {
        message: "A pending tag's name holds a character that can't be seen",
      })
    }
    const key = tagNameKey(en)
    if (!requests.has(key)) {
      requests.set(key, {
        id: entry.id ?? createUuid7(),
        name: { en, cy: null },
      })
    }
  }
  return [...requests.values()]
}

/**
 * One tenant's private server scratches, draft saves and snapshot-pinned publication on
 * the API (STY-225, STY-226, STY-220, STY-221, STY-186 D2, D9, D16, STY-227 S1–S2):
 * reads (`GET …/scratch`), private writes (`PUT …/scratch` with `expectedVersion` and
 * private `newTags`, never calling `POST /tags` or replaying on network failure),
 * discards (`DELETE …/scratch`, versioned query or explicit unconditional recovery),
 * active pending-tag resolution (`POST /tags`, Save time only), single-replay saves
 * (`POST …/save` and `POST …/save-and-publish`), and snapshot-pinned publication
 * (`POST …/publish`, with one `GET …/roadmaps` re-read on publication conflict).
 * Each roadmap is named by the API's UUID (`Roadmap.itemsLocation`).
 */
export class ApiRoadmapScratchRepository implements RoadmapScratchRepository {
  readonly #context: TenantApiContext
  readonly #itemsRevisions: RoadmapItemsRevisionReader

  constructor({
    http,
    tenantSlug,
    itemsRevisions,
  }: ApiRoadmapScratchRepositoryOptions) {
    this.#context = createTenantApiContext(http, tenantSlug)
    this.#itemsRevisions = itemsRevisions
  }

  itemsRevision(roadmap: Pick<Roadmap, "itemsLocation">): number | undefined {
    return this.#itemsRevisions.get(roadmap.itemsLocation)
  }

  /** Reads the caller's private scratch (`GET …/scratch`) and hydrates it onto `items`. */
  async readScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    items: readonly RoadmapItem[],
    options?: RepositoryReadOptions,
  ): Promise<ReadScratchOutcome> {
    const fetched = await fetchStoredScratch(this.#context, roadmap, options)
    if (fetched.status !== "stored") return fetched
    if (
      !Number.isSafeInteger(fetched.scratch.baseRevision) ||
      fetched.scratch.baseRevision < 1
    ) {
      throw new AppError("invalid-response", {
        message: "Roadmaps API returned a scratch with an invalid baseRevision",
      })
    }
    return hydrateScratch(fetched.scratch, items)
  }

  /** Checks whether the caller holds private server edits (`GET …/scratch`) without shared items. */
  async checkPrivateEdits(
    roadmap: Pick<Roadmap, "itemsLocation">,
    options?: RepositoryReadOptions,
  ): Promise<CheckPrivateEditsOutcome> {
    const fetched = await fetchStoredScratch(this.#context, roadmap, options)
    if (fetched.status !== "stored") return fetched
    return hasStoredScratchChanges(fetched.scratch.payload)
      ? { status: "present" }
      : { status: "absent" }
  }

  /** Writes private edits (`PUT …/scratch`) under `expectedVersion` without replaying on failure. */
  async writeScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: WriteScratchInput,
  ): Promise<WriteScratchOutcome> {
    const write = privateScratchWrite(input)
    try {
      const { version, updatedAt } = await this.#context.http.put(
        scratchPath(this.#context, roadmap),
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
      const refusal = scratchMutationRefusal(error)
      if (refusal !== null) return refusal
      if (isInvalidScratchWrite(error)) return { status: "invalid" }
      throw error
    }
  }

  /** Discards the caller's private scratch (`DELETE …/scratch`) without replaying on failure. */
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
      await this.#context.http.delete(
        scratchPath(this.#context, roadmap),
        zRoadmapScratchDeletedResponse,
        guard.mode === "versioned"
          ? { query: { expectedVersion: guard.expectedVersion } }
          : undefined,
      )
      return { status: "discarded" }
    } catch (error) {
      const refusal = scratchMutationRefusal(error)
      if (refusal !== null) return refusal
      throw error
    }
  }

  /**
   * Resolves pending tags (`POST …/tags`) without replaying on failure. Every name is
   * checked before the first is sent, so one that can't be sent leaves no tag created and
   * unreturned.
   */
  async resolveTags(
    tags: readonly TagResolutionRequest[],
  ): Promise<ResolveTagsOutcome> {
    const resolved: ResolvedTagMatch[] = []
    const retired: LocalisedText[] = []
    const overLimit: LocalisedText[] = []
    for (const body of tagRequests(tags)) {
      try {
        const answer = await this.#context.http.post(
          `${this.#context.tenantPath}/tags`,
          zRoadmapTagResponse,
          { body, idempotencyKey: crypto.randomUUID() },
        )
        resolved.push({
          requestedId: body.id,
          requestedEn: body.name.en,
          tag: {
            id: answer.id,
            en: answer.name.en,
            cy: answer.name.cy ?? "",
          },
        })
      } catch (error) {
        // Carry on past a refused name: a later one may match an active tag, and every
        // refused one is named at once (CHO-082 S2).
        const code = error instanceof ApiError ? error.code : undefined
        const name = { en: body.name.en, cy: "" }
        if (code === "tag.retired") retired.push(name)
        else if (code === "tag.limit_reached") overLimit.push(name)
        else throw error
      }
    }

    return retired.length + overLimit.length > 0
      ? { status: "refused", resolved, retired, overLimit }
      : { status: "resolved", tags: resolved }
  }

  saveAndPublish(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome> {
    return this.#postSave(roadmap, "save-and-publish", input)
  }

  saveDraft(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome> {
    return this.#postSave(roadmap, "save", input)
  }

  async #postSave(
    roadmap: Pick<Roadmap, "itemsLocation">,
    route: "save" | "save-and-publish",
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome> {
    if (input.scratchVersion.trim() === "") {
      throw new AppError("unknown", {
        message: "Saving a scratch requires a non-blank scratchVersion",
      })
    }
    const note = input.note?.trim()
    // Draft saves omit republishIfPublished (STY-187 D6); blank notes stay off the wire (D10).
    const body: SaveRoadmapRequest | SaveAndPublishRoadmapRequest = {
      scratchVersion: input.scratchVersion,
      ...(note ? { note } : {}),
    }
    const saved = await sendReplayingOnce((idempotencyKey) =>
      this.#context.http.post(
        `${roadmapPath(this.#context, roadmap.itemsLocation)}/${route}`,
        zRoadmapResponse,
        { body, idempotencyKey },
      ),
    )
    if (saved.status === "unconfirmed") return { status: "unconfirmed" }
    if (saved.status === "refused") {
      return settleSaveRefusal(saved.error, saved.replayed, input)
    }
    const fresh = toRoadmap(saved.answer)
    if (route === "save-and-publish" && !fresh.published) {
      return { status: "unconfirmed" }
    }
    return {
      status: "saved",
      public: fresh.published,
      roadmap: fresh,
      replayed: saved.replayed,
    }
  }

  async publishSnapshot(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: PublishSnapshotInput,
  ): Promise<PublishSnapshotOutcome> {
    const outcome = await sendPinnedPublish({
      context: this.#context,
      roadmapUuid: roadmap.itemsLocation,
      input,
      readRoadmaps: async () => {
        const { roadmaps } = await this.#context.http.get(
          `${this.#context.tenantPath}/roadmaps`,
          zRoadmapsResponse,
        )
        return roadmaps.map(toRoadmap)
      },
    })
    return outcome.status === "snapshot-unreadable"
      ? { status: "snapshot-unreadable" }
      : outcome
  }

  unpublishRoadmap(
    roadmap: Pick<Roadmap, "itemsLocation">,
  ): Promise<UnpublishRoadmapOutcome> {
    return sendUnpublish({
      context: this.#context,
      roadmapUuid: roadmap.itemsLocation,
    })
  }
}
