import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListSnapshotsOutcome,
  ReadSnapshotOutcome,
  RoadmapSnapshotsRepository,
} from "@/domain/roadmap/roadmap-snapshots-repository"

export function makeSnapshotDetail(
  id: string,
  overrides: Partial<RoadmapSnapshotDetail> = {},
): RoadmapSnapshotDetail {
  return {
    id,
    revision: 1,
    kind: "save",
    createdAt: "2026-11-18T11:20:00Z",
    author: { kind: "person", displayName: "Carys Evans" },
    note: "Saved version",
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
    roadmap: {
      id: "nhs-wales-app",
      shortName: "nhs-wales-app",
      title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
      statusLabel: { en: "Live", cy: "Byw" },
      productLead: "Carys Evans",
      lastUpdated: "2026-11-18",
      vision: null,
      serviceDescription: null,
      family: { en: "Patient access", cy: "Mynediad cleifion" },
      familyId: "fam-1",
      colour: null,
      category: { en: "Public", cy: "Cyhoeddus" },
      categoryId: "cat-1",
    },
    items: [],
    organisations: [],
    ...overrides,
  }
}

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
 * Shared test double for `RoadmapSnapshotsRepository` used by hook and page tests
 * across `STY-229`, `STY-188` and `STY-218` (replacing per-file ad-hoc fakes).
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
  }
}
