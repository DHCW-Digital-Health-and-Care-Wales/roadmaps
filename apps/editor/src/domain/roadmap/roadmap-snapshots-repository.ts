import type { Roadmap } from "./roadmap"
import type { RepositoryReadOptions } from "./roadmap-repository"
import type {
  RoadmapSnapshotDetail,
  RoadmapSnapshotsPage,
  SnapshotHistoryFilter,
} from "./roadmap-snapshot"
import type {
  ItemSaveChange,
  ProductSaveChange,
  SaveChange,
  SaveHistoryPage,
} from "./save-history"

/**
 * Outcome of reading one saved snapshot (`GET …/snapshots/{snapshotId}`, STY-184 D6–D8,
 * STY-229 S2, S6).
 *
 * - `"loaded"`: the snapshot was read and parsed cleanly (0 items is legal).
 * - `"not-found"`: unknown or malformed snapshot ID, or non-disclosing `404`/`403` (`3R1`).
 * - `"unreadable"`: stored snapshot failed API schema validation (`409
 *   roadmap.snapshot_unreadable`, `3R2`), which must not be retried as a transient error.
 */
export type ReadSnapshotOutcome =
  | { readonly status: "loaded"; readonly snapshot: RoadmapSnapshotDetail }
  | { readonly status: "not-found" }
  | { readonly status: "unreadable" }

/**
 * Query options for keyset-paginated snapshot history reads (`GET …/snapshots`,
 * STY-223, STY-188 D2, D12, D17).
 */
export interface ListSnapshotsOptions extends RepositoryReadOptions {
  /** `"all"` (default, newest save first) or `"published"` (distinct published versions). */
  readonly filter?: SnapshotHistoryFilter | undefined
  /** Page size (`1..100`, defaults to `SNAPSHOT_HISTORY_PAGE_SIZE`). */
  readonly limit?: number | undefined
  /** Keyset cursor returned as `nextBeforeRevision` by the preceding page. */
  readonly beforeRevision?: number | undefined
}

/**
 * Outcome of listing a roadmap's snapshots (`GET …/snapshots`, STY-223, STY-188 D15).
 * Maps `404`/`403` to non-disclosing `"not-found"` without revealing other tenants or
 * roadmaps; transient/auth failures reject with `AppError`.
 */
export type ListSnapshotsOutcome =
  | { readonly status: "loaded"; readonly page: RoadmapSnapshotsPage }
  | { readonly status: "not-found" }

export interface ListHistoryOptions extends RepositoryReadOptions {
  /** The preceding page's `nextBeforeRevision`. */
  readonly beforeRevision?: number | undefined
}

/**
 * Outcome of listing the saves that changed an item (STY-282) or the product details
 * (STY-289). `"not-found"` is an item the roadmap never held, or a roadmap the person may
 * not see, told apart to nobody.
 */
export type ListHistoryOutcome<Change extends SaveChange = SaveChange> =
  | { readonly status: "loaded"; readonly page: SaveHistoryPage<Change> }
  | { readonly status: "not-found" }

/**
 * API-only domain port for reading saved roadmap snapshots and paginated history
 * (ADR-002, STY-188 D2, D12–D15, D17, STY-229 D1–D2). Google Sheets mode has no
 * snapshots and never binds an implementation.
 */
export interface RoadmapSnapshotsRepository {
  getSnapshot(
    roadmap: Pick<Roadmap, "itemsLocation">,
    snapshotId: string,
    options?: RepositoryReadOptions,
  ): Promise<ReadSnapshotOutcome>
  listSnapshots(
    roadmap: Pick<Roadmap, "itemsLocation">,
    options?: ListSnapshotsOptions,
  ): Promise<ListSnapshotsOutcome>
  /** Lists the saves that changed one item, `SNAPSHOT_HISTORY_PAGE_SIZE` at a time. */
  listItemHistory(
    roadmap: Pick<Roadmap, "itemsLocation">,
    itemId: string,
    options?: ListHistoryOptions,
  ): Promise<ListHistoryOutcome<ItemSaveChange>>
  /** Lists the saves that changed the product details, paged as an item's are. */
  listProductDetailsHistory(
    roadmap: Pick<Roadmap, "itemsLocation">,
    options?: ListHistoryOptions,
  ): Promise<ListHistoryOutcome<ProductSaveChange>>
}

/**
 * A tenant's snapshot repository in API mode, or `null` outside any tenant and in
 * Google Sheets mode (ADR-002, STY-188 D17).
 */
export type RoadmapSnapshotsRepositoryFor = (
  tenantSlug: string | null,
) => RoadmapSnapshotsRepository | null
