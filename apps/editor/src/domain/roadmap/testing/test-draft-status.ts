import type { RoadmapDraftStatus } from "../roadmap"

/** Published roadmap whose active publication matches its latest saved snapshot. */
export const PUBLISHED_UP_TO_DATE: RoadmapDraftStatus = {
  latestSnapshotId: "snap-1",
  publication: {
    snapshotId: "snap-1",
    publishedAt: "2026-12-10T09:00:00Z",
  },
  hasUnpublishedChanges: false,
}

/** Published roadmap whose shared draft differs from its active publication. */
export const PUBLISHED_WITH_DRAFT: RoadmapDraftStatus = {
  latestSnapshotId: "snap-2",
  publication: {
    snapshotId: "snap-1",
    publishedAt: "2026-12-10T09:00:00Z",
  },
  hasUnpublishedChanges: true,
}

/** Roadmap with a saved draft snapshot that has no active publication. */
export const NEVER_PUBLISHED: RoadmapDraftStatus = {
  latestSnapshotId: "snap-1",
  publication: null,
  hasUnpublishedChanges: false,
}
