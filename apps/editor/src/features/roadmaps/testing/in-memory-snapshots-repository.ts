import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListSnapshotsOutcome,
  ReadSnapshotOutcome,
  RoadmapSnapshotsRepository,
} from "@/domain/roadmap/roadmap-snapshots-repository"

export interface InMemorySnapshotsRepositoryOptions {
  readonly snapshots: readonly RoadmapSnapshotDetail[]
  readonly getSnapshot?: (
    snapshotId: string,
  ) => Promise<ReadSnapshotOutcome> | ReadSnapshotOutcome
  readonly listSnapshots?: (
    filter: "all" | "published",
  ) => Promise<ListSnapshotsOutcome> | ListSnapshotsOutcome
}

/**
 * Shared in-memory `RoadmapSnapshotsRepository` double for hook and page tests
 * (`STY-218` publication, unpublish, metadata-lookup and draft-save tests).
 */
export function createInMemorySnapshotsRepository({
  snapshots,
  getSnapshot,
  listSnapshots,
}: InMemorySnapshotsRepositoryOptions): RoadmapSnapshotsRepository {
  const byId = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]))
  return {
    async getSnapshot(_roadmap, snapshotId) {
      if (getSnapshot !== undefined) {
        return getSnapshot(snapshotId)
      }
      const found = byId.get(snapshotId)
      return found !== undefined
        ? { status: "loaded", snapshot: found }
        : { status: "not-found" }
    },
    async listSnapshots(_roadmap, options) {
      const filter = options?.filter ?? "all"
      if (listSnapshots !== undefined) {
        return listSnapshots(filter)
      }
      const ordered = [...snapshots]
        .filter((snapshot) =>
          filter === "published"
            ? snapshot.isPublished || snapshot.lastPublishedAt !== null
            : true,
        )
        .sort((left, right) => right.revision - left.revision)
      return {
        status: "loaded",
        page: { snapshots: ordered, nextBeforeRevision: null },
      }
    },
    listItemHistory: () => Promise.resolve({ status: "not-found" }),
    listProductDetailsHistory: () => Promise.resolve({ status: "not-found" }),
  }
}
