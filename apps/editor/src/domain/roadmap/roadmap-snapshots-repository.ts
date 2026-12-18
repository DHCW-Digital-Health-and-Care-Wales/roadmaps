import type { Roadmap } from "./roadmap"
import type { RepositoryReadOptions } from "./roadmap-repository"
import type { RoadmapSnapshotDetail } from "./roadmap-snapshot"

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
 * API-only domain port for reading saved roadmap snapshots (ADR-002, STY-188 D2, D17,
 * STY-229 D1–D2). Extended by STY-188 with paginated list reads (`listSnapshots`).
 * Google Sheets mode has no snapshots and never binds an implementation.
 */
export interface RoadmapSnapshotsRepository {
  getSnapshot(
    roadmap: Pick<Roadmap, "itemsLocation">,
    snapshotId: string,
    options?: RepositoryReadOptions,
  ): Promise<ReadSnapshotOutcome>
}

/**
 * A tenant's snapshot repository in API mode, or `null` outside any tenant and in
 * Google Sheets mode (ADR-002, STY-188 D17).
 */
export type RoadmapSnapshotsRepositoryFor = (
  tenantSlug: string | null,
) => RoadmapSnapshotsRepository | null
