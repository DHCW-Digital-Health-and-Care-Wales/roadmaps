import type { LocalisedText } from "./localised-text"
import type { Roadmap } from "./roadmap"
import type {
  PublishOutcome,
  RoadmapChanges,
  UnlistedItemChoices,
} from "./roadmap-changes"
import type { RoadmapItem, RoadmapTag } from "./roadmap-item"
import type { RepositoryReadOptions } from "./roadmap-repository"

/**
 * A tag identity carried beside hydrated or written scratch changes (STY-186 D2, D7,
 * D9): either a private pending tag (`payload.newTags`, stable UUIDv7 keyed by
 * `tagNameKey`) or a resolved tenant tag referenced only in pending values
 * (`tagIds.value` outside an item's `tagIds.base`, or `newItems[].tagIds`), kept so
 * re-serialisation preserves its tenant UUID without minting a private tag.
 */
export type ScratchTag = RoadmapTag & { readonly id: string }

/**
 * What hydrating a stored scratch over the current shared roadmap items had to drop or
 * prune (STY-186 D5, D8).
 */
interface ScratchReconciliation {
  /**
   * Active item edits dropped because the shared roadmap no longer holds their item
   * (e.g. a co-lead deleted it while the tab was closed): what the calm hydration notice
   * counts. Converged removals (and dormant edits beneath them) are not counted here.
   */
  readonly droppedOrphanCount: number
  /**
   * Whether hydration altered the stored payload (dropped orphan edits, converged
   * removals and their dormant edits, empty item edits, or unreferenced/duplicate
   * pending tags), signalling one reconciling write-back.
   */
  readonly changed: boolean
}

/** The caller's stored scratch hydrated onto the roadmap's current shared items. */
export interface HydratedScratch {
  readonly version: string
  /**
   * The items revision the scratch's bases were read at: preserved across re-syncs so
   * conflict review keeps the original baseline (STY-186 D8).
   */
  readonly baseRevision: number
  /** When the scratch was last written, as epoch milliseconds. */
  readonly updatedAt: number
  readonly changes: RoadmapChanges
  /** Pruned, deduplicated private pending tags referenced by `changes`. */
  readonly pendingTags: readonly ScratchTag[]
  /**
   * Pruned, deduplicated tenant tags referenced only in pending values (`tagIds.value`
   * outside an item's `tagIds.base`, or `newItems[].tagIds`), so subsequent private
   * writes preserve their tenant UUIDs instead of minting private tags.
   */
  readonly resolvedTags: readonly ScratchTag[]
  readonly reconciliation: ScratchReconciliation
}

/** What reading a roadmap's private scratch (`GET …/scratch`) came to (STY-221 S1). */
export type ReadScratchOutcome =
  | { readonly status: "loaded"; readonly scratch: HydratedScratch }
  | { readonly status: "absent" }
  | { readonly status: "unreadable" }
  | { readonly status: "not-found" }

/**
 * Result of checking whether the caller holds server private edits on a direct snapshot
 * visit without requiring the current shared draft's items (`STY-218` S4, S8, D4).
 */
export type CheckPrivateEditsOutcome =
  | { readonly status: "present" }
  | { readonly status: "absent" }
  | { readonly status: "unreadable" }
  | { readonly status: "not-found" }

/** What writing a roadmap's private scratch (`PUT …/scratch`) sends (STY-220 S2). */
export interface WriteScratchInput {
  readonly changes: RoadmapChanges
  readonly baseRevision: number
  /** `null` creates only when absent; a UUID replaces only that stored version. */
  readonly expectedVersion: string | null
  /** Previously assigned private pending tags for this roadmap, for stable UUIDv7s. */
  readonly pendingTags?: readonly ScratchTag[]
  /** Previously hydrated tenant tags referenced only in pending values, for stable UUIDs. */
  readonly resolvedTags?: readonly ScratchTag[]
}

/** What writing a roadmap's private scratch came to (STY-220 S2, STY-186 D2, D10). */
export type WriteScratchOutcome =
  | {
      readonly status: "written"
      readonly version: string
      /** When the scratch was written, as epoch milliseconds. */
      readonly updatedAt: number
      /** Pruned, deduplicated private pending tags written in `payload.newTags`. */
      readonly pendingTags: readonly ScratchTag[]
      /** Pruned, deduplicated tenant tags preserved in pending values. */
      readonly resolvedTags: readonly ScratchTag[]
    }
  | { readonly status: "version-conflict" }
  /** The server refused the payload as invalid (`400`, `413`, `422`): never retry blindly. */
  | { readonly status: "invalid" }
  | { readonly status: "not-found" }

/**
 * How `DELETE …/scratch` guards a discard (STY-220 S3, STY-186 D2, D5):
 * - `versioned`: sends `?expectedVersion=<version>`, refusing a mismatch with
 *   `version-conflict` (ordinary Discard, zero-edit auto-delete, reconcile-to-zero).
 * - `unconditional`: omits the query parameter to delete any stored scratch including an
 *   unreadable one (`409 scratch.unreadable`), for explicit user-confirmed recovery only.
 */
export type DiscardScratchGuard =
  | { readonly mode: "versioned"; readonly expectedVersion: string }
  | { readonly mode: "unconditional" }

/** What discarding a roadmap's private scratch came to (STY-220 S3). */
export type DiscardScratchOutcome =
  | { readonly status: "discarded" }
  | { readonly status: "version-conflict" }
  | { readonly status: "not-found" }

/** One private tag to resolve against the tenant's tag list at Save time (STY-186 D2, D9). */
export interface TagResolutionRequest {
  /** Existing private pending UUIDv7 when assigned, or `null` to mint one. */
  readonly id: string | null
  readonly en: string
}

/** One active tag matched or created by `POST /tags`. */
export interface ResolvedTagMatch {
  /** The UUIDv7 sent to `POST /tags` (either the pending tag's or freshly minted). */
  readonly requestedId: string
  /** The collapsed English tag name sent to `POST /tags`, for keying controller state. */
  readonly requestedEn: string
  /** The active tenant tag answered (`tag.id !== requestedId` when an existing tag matched). */
  readonly tag: ScratchTag
}

/** What resolving active pending tags before Save came to (STY-186 D2, D9). */
export type ResolveTagsOutcome =
  | {
      readonly status: "resolved"
      readonly tags: readonly ResolvedTagMatch[]
    }
  /** At least one name was refused, the rest of the batch still being resolved (CHO-082 D6). */
  | {
      readonly status: "refused"
      /** Any active tags resolved beside the refused ones, so their IDs are kept. */
      readonly resolved: readonly ResolvedTagMatch[]
      /** Names of retired tenant tags (`409 tag.retired`). */
      readonly retired: readonly LocalisedText[]
      /** Names not added, the tenant being at its limit of tags (`409 tag.limit_reached`). */
      readonly overLimit: readonly LocalisedText[]
    }

/**
 * Save mode tracked by the scratch controller and save hooks:
 * - `"save-draft"`: shared-draft `POST …/save` omitting `republishIfPublished` (`saveDraft`, STY-187 D6).
 * - `"save-and-publish"`: atomic `POST …/save-and-publish` (`saveAndPublish`, STY-186 D16, STY-217).
 */
export type SaveScratchMode = "save-draft" | "save-and-publish"

/** What committing a synced scratch via `saveDraft` or `saveAndPublish` sends (STY-227 S1, STY-187 D6–D8). */
export interface SaveDraftInput {
  /** The exact stored scratch version (`scratchVersion`) to save. */
  readonly scratchVersion: string
  /** The changes held in that scratch, for mapping conflict and choice refusals. */
  readonly changes: RoadmapChanges
  /** Private pending tags known to the controller, for refusal tag naming. */
  readonly pendingTags?: readonly ScratchTag[]
  /** Resolved tenant tags known to the controller, for refusal tag naming. */
  readonly resolvedTags?: readonly ScratchTag[]
  /** Optional save note sent only on Save; blank-only values are omitted (STY-187 D8, D10). */
  readonly note?: string | null | undefined
}

/** What saving a synced scratch came to (STY-226 S1–S2, STY-186 D9, D16, STY-227 S1–S2). */
export type SaveScratchOutcome =
  | {
      readonly status: "saved"
      readonly public: boolean
      /** Fresh roadmap returned by the API, including `draftStatus` (STY-227 S1). */
      readonly roadmap: Roadmap
      /**
       * `true` when answered by a lost-answer replay (`roadmap_now(...)`), whose
       * `latestSnapshotId` may belong to a co-lead's later save (STY-187 D9, STY-227 S2).
       */
      readonly replayed: boolean
    }
  | { readonly status: "unconfirmed" }
  | { readonly status: "version-conflict" }
  | { readonly status: "unreadable" }
  /** Stored snapshot could not be read on `POST …/save-and-publish` (`409 roadmap.snapshot_unreadable`). */
  | { readonly status: "snapshot-unreadable" }
  | { readonly status: "roadmap-not-found" }
  /**
   * Nothing was saved: the tenant is at its limit of tags, so the new tags named
   * `overLimit` were not added; `retired` has any retired ones refused with them, by the
   * items given them (CHO-082 S2, STY-271 S3). Retired tags alone are `not-listed`.
   */
  | {
      readonly status: "tag-limit-reached"
      readonly overLimit: readonly LocalisedText[]
      readonly retired: readonly UnlistedItemChoices[]
    }
  | Extract<PublishOutcome, { status: "refused" | "not-listed" }>

/** What snapshot-pinned publication (`POST …/publish`) sends without writing the scratch (STY-227 S1, STY-187 D7–D8). */
export interface PublishSnapshotInput {
  /** The confirmed snapshot UUID to publish. */
  readonly snapshotId: string
  /** The confirmed currently published snapshot UUID, or `null` when unpublished. */
  readonly expectedPublishedSnapshotId: string | null
}

/** What snapshot-pinned publication came to (STY-227 S1, STY-187 D7–D9, STY-218 D7). */
export type PublishSnapshotOutcome =
  | {
      readonly status: "published"
      /** Fresh roadmap returned by the API, including `draftStatus`. */
      readonly roadmap: Roadmap
      /** `true` when answered by a lost-answer replay. */
      readonly replayed: boolean
    }
  /** Active publication changed before this write (`409 roadmap.publication_conflict`). */
  | { readonly status: "changed"; readonly roadmap: Roadmap }
  | { readonly status: "unconfirmed" }
  /** Stored snapshot could not be read (`409 roadmap.snapshot_unreadable`). */
  | { readonly status: "snapshot-unreadable" }
  | { readonly status: "roadmap-not-found" }

/** What unpublishing a roadmap (`POST …/unpublish`) came to (`STY-218` D5, D7). */
export type UnpublishRoadmapOutcome =
  | {
      readonly status: "unpublished"
      /** Fresh roadmap returned by the API, with `published: false` and `publication: null`. */
      readonly roadmap: Roadmap
      /** `true` when answered by a lost-answer replay. */
      readonly replayed: boolean
    }
  | { readonly status: "unconfirmed" }
  | { readonly status: "roadmap-not-found" }

/**
 * API-only port for a tenant's private server scratches, draft saves, pinned
 * publication and unpublishing (ADR-002, STY-225 S2, STY-186 D2, STY-227 S1, STY-218),
 * bound to one tenant so the shared `RoadmapRepository` and Google Sheets adapter stay
 * unchanged. Rejects with an `AppError` for auth (`unauthenticated`), permission
 * (`forbidden`) and transport/server failures, and with the signal's abort reason on read
 * cancellation. Writes, discards and tag resolutions are never replayed on network
 * failure; `saveAndPublish`, `saveDraft`, `publishSnapshot` and `unpublishRoadmap` replay
 * once under one idempotency key and never retry a version conflict blindly.
 */
export interface RoadmapScratchRepository {
  /**
   * The revision `listRoadmapItems` last read for `roadmap` in this tenant, or
   * `undefined` before an items read has completed (or after sign-out).
   */
  itemsRevision(roadmap: Pick<Roadmap, "itemsLocation">): number | undefined
  /** Reads the caller's own scratch and hydrates it onto `items`. */
  readScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    items: readonly RoadmapItem[],
    options?: RepositoryReadOptions,
  ): Promise<ReadScratchOutcome>
  /**
   * Checks whether the caller currently holds server private edits (`GET …/scratch`)
   * without needing the shared draft's current items (`STY-218` S4, S8, D4).
   */
  checkPrivateEdits(
    roadmap: Pick<Roadmap, "itemsLocation">,
    options?: RepositoryReadOptions,
  ): Promise<CheckPrivateEditsOutcome>
  /** Writes private edits under `expectedVersion`, keeping pending tags private. */
  writeScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: WriteScratchInput,
  ): Promise<WriteScratchOutcome>
  /** Discards the caller's own scratch with a version guard or explicit recovery. */
  discardScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    guard: DiscardScratchGuard,
  ): Promise<DiscardScratchOutcome>
  /** Resolves active pending tags via `POST /tags` with their stable UUIDv7s. */
  resolveTags(
    tags: readonly TagResolutionRequest[],
  ): Promise<ResolveTagsOutcome>
  /** Saves the synced scratch and publishes it atomically (`POST …/save-and-publish`, STY-186 D16, STY-217). */
  saveAndPublish(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome>
  /** Saves the synced scratch to the shared draft, omitting `republishIfPublished` (STY-187 D6). */
  saveDraft(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome>
  /** Publishes a confirmed snapshot under its active-publication precondition without writing the scratch (STY-187 D8). */
  publishSnapshot(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: PublishSnapshotInput,
  ): Promise<PublishSnapshotOutcome>
  /** Ends the roadmap's active publication (`POST …/unpublish`, `{}`) without writing the scratch (`STY-218` D5). */
  unpublishRoadmap(
    roadmap: Pick<Roadmap, "itemsLocation">,
  ): Promise<UnpublishRoadmapOutcome>
}

/**
 * A tenant's private scratch repository: in API mode the tenant's own, the same each
 * time it is asked for, and `null` outside any tenant and in Sheets mode.
 */
export type RoadmapScratchRepositoryFor = (
  tenantSlug: string | null,
) => RoadmapScratchRepository | null
