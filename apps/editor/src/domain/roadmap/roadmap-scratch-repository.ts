import type { LocalisedText } from "./localised-text"
import type { Roadmap } from "./roadmap"
import type { RoadmapChanges } from "./roadmap-changes"
import type { RoadmapItem } from "./roadmap-item"
import type { RepositoryReadOptions } from "./roadmap-repository"

/**
 * A tag identity carried beside hydrated or written scratch changes (STY-186 D2, D7,
 * D9): either a private pending tag (`payload.newTags`, stable UUIDv7 keyed by
 * `pendingTagKey`) or a resolved tenant tag referenced only in pending values
 * (`tagIds.value` outside an item's `tagIds.base`, or `newItems[].tagIds`), kept so
 * re-serialisation preserves its tenant UUID without minting a private tag.
 */
export interface ScratchTag {
  readonly id: string
  readonly name: LocalisedText
}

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
interface HydratedScratch {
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

/**
 * API-only port for a tenant's private server scratches (ADR-002, STY-225 S2, STY-186 D2),
 * bound to one tenant so the shared `RoadmapRepository` and Google Sheets adapter stay
 * unchanged. Rejects with an `AppError` for auth (`unauthenticated`), permission
 * (`forbidden`) and transport/server failures, and with the signal's abort reason on
 * read cancellation. Writes and discards are never replayed on network failure.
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
}

/**
 * A tenant's private scratch repository: in API mode the tenant's own, the same each
 * time it is asked for, and `null` outside any tenant and in Sheets mode.
 */
export type RoadmapScratchRepositoryFor = (
  tenantSlug: string | null,
) => RoadmapScratchRepository | null
