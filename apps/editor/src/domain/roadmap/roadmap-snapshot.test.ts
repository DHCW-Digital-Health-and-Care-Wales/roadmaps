import { describe, expect, it } from "vitest"

import {
  flattenSnapshotPages,
  otherPublishedSnapshotId,
  reconcileSnapshotRow,
  resolveSnapshotStatus,
  SNAPSHOT_HISTORY_PAGE_SIZE,
  snapshotTimePrecisions,
  type RoadmapSnapshotMetadata,
} from "./roadmap-snapshot"

const V1 = "019b0000-0000-7000-8000-000000001001"
const V2 = "019b0000-0000-7000-8000-000000001002"
const V3 = "019b0000-0000-7000-8000-000000001003"

describe("resolveSnapshotStatus", () => {
  it("identifies a published snapshot older than the latest shared draft", () => {
    expect(
      resolveSnapshotStatus(
        { id: V1, isPublished: true, isLatestDraft: false },
        {
          currentDraftStatus: {
            latestSnapshotId: V2,
            publication: {
              snapshotId: V1,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
          snapshotUpdatedAt: 200,
          roadmapUpdatedAt: 100,
        },
      ),
    ).toEqual({
      isPublished: true,
      isLatestDraft: false,
      otherPublishedSnapshotId: null,
    })
  })

  it("identifies the latest shared draft (published or not)", () => {
    expect(
      resolveSnapshotStatus({
        id: V2,
        isPublished: true,
        isLatestDraft: true,
      }),
    ).toEqual({
      isPublished: true,
      isLatestDraft: true,
      otherPublishedSnapshotId: null,
    })
  })

  it("names the active publication when viewing a different snapshot", () => {
    expect(
      resolveSnapshotStatus(
        { id: V1, isPublished: false, isLatestDraft: false },
        {
          currentDraftStatus: {
            latestSnapshotId: V3,
            publication: {
              snapshotId: V2,
              publishedAt: "2026-12-14T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
          snapshotUpdatedAt: 200,
          roadmapUpdatedAt: 100,
        },
      ),
    ).toEqual({
      isPublished: false,
      isLatestDraft: false,
      otherPublishedSnapshotId: V2,
    })
  })

  it("prefers a strictly fresher roadmap list read when a co-lead republished after the snapshot loaded", () => {
    expect(
      resolveSnapshotStatus(
        { id: V1, isPublished: true, isLatestDraft: false },
        {
          currentDraftStatus: {
            latestSnapshotId: V2,
            publication: {
              snapshotId: V2,
              publishedAt: "2026-12-15T10:00:00Z",
            },
            hasUnpublishedChanges: false,
          },
          snapshotUpdatedAt: 100,
          roadmapUpdatedAt: 250,
        },
      ),
    ).toEqual({
      isPublished: false,
      isLatestDraft: false,
      otherPublishedSnapshotId: V2,
    })
  })

  it("keeps the snapshot read authoritative over an older cached roadmap list", () => {
    expect(
      resolveSnapshotStatus(
        { id: V1, isPublished: false, isLatestDraft: false },
        {
          currentDraftStatus: {
            latestSnapshotId: V2,
            publication: {
              snapshotId: V1,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
          snapshotUpdatedAt: 250,
          roadmapUpdatedAt: 100,
        },
      ),
    ).toEqual({
      isPublished: false,
      isLatestDraft: false,
      otherPublishedSnapshotId: null,
    })
  })

  it("returns another active publication ID from draftStatus or null when same or unpublished", () => {
    const draftStatus = {
      latestSnapshotId: V2,
      publication: { snapshotId: V1, publishedAt: "2026-12-10T09:00:00Z" },
      hasUnpublishedChanges: true,
    }
    expect(otherPublishedSnapshotId(draftStatus, V2)).toBe(V1)
    expect(otherPublishedSnapshotId(draftStatus, V1)).toBeNull()
    expect(
      otherPublishedSnapshotId({ ...draftStatus, publication: null }, V2),
    ).toBeNull()
    expect(otherPublishedSnapshotId(undefined, V2)).toBeNull()
  })
})

function makeMetadata(
  overrides: Partial<RoadmapSnapshotMetadata> & { id: string },
): RoadmapSnapshotMetadata {
  return {
    revision: 1,
    kind: "save",
    createdAt: "2026-12-10T09:00:00.000Z",
    author: { kind: "person", displayName: "Carys Evans" },
    note: null,
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
    ...overrides,
  }
}

describe("snapshot history helpers (STY-188 D2, D12, D14)", () => {
  it("uses ten snapshots per page by default", () => {
    expect(SNAPSHOT_HISTORY_PAGE_SIZE).toBe(10)
  })

  it("keeps minute precision for distinct save times and increases precision only for colliding groups", () => {
    const tMinuteA = new Date(2026, 11, 14, 9, 35, 10, 0).toISOString()
    const tMinuteB = new Date(2026, 11, 14, 9, 35, 42, 0).toISOString()
    const tSecondA = new Date(2026, 11, 10, 11, 5, 18, 120).toISOString()
    const tSecondB = new Date(2026, 11, 10, 11, 5, 18, 840).toISOString()
    const tSecondC = new Date(2026, 11, 10, 11, 5, 55, 0).toISOString()
    const tUnique = new Date(2026, 10, 18, 14, 20, 0, 0).toISOString()

    const precisions = snapshotTimePrecisions([
      { id: "m1", createdAt: tMinuteA },
      { id: "m2", createdAt: tMinuteB },
      { id: "s1", createdAt: tSecondA },
      { id: "s2", createdAt: tSecondB },
      { id: "s3", createdAt: tSecondC },
      { id: "u1", createdAt: tUnique },
      { id: "bad", createdAt: "not-a-date" },
    ])

    expect(precisions.get("m1")).toBe("second")
    expect(precisions.get("m2")).toBe("second")
    expect(precisions.get("s1")).toBe("millisecond")
    expect(precisions.get("s2")).toBe("millisecond")
    expect(precisions.get("s3")).toBe("second")
    expect(precisions.get("u1")).toBe("minute")
    expect(precisions.get("bad")).toBe("minute")
  })

  it("flattens pages in order and deduplicates overlapping snapshot IDs keeping the newest occurrence", () => {
    const first = makeMetadata({ id: V3, revision: 5, isLatestDraft: true })
    const second = makeMetadata({ id: V2, revision: 3, isPublished: true })
    const duplicate = makeMetadata({ id: V2, revision: 3, isPublished: false })
    const third = makeMetadata({ id: V1, revision: 1 })

    const rows = flattenSnapshotPages([
      { snapshots: [first, second], nextBeforeRevision: 3 },
      { snapshots: [duplicate, third], nextBeforeRevision: null },
    ])

    expect(rows.map((row) => row.id)).toEqual([V3, V2, V1])
    expect(rows[1]?.isPublished).toBe(true)
    expect(flattenSnapshotPages([])).toEqual([])
  })

  it("reconciles row markers and active publication date from a strictly fresher roadmap draftStatus", () => {
    const row = makeMetadata({
      id: V1,
      isPublished: false,
      isLatestDraft: true,
      lastPublishedAt: "2026-11-18T10:00:00Z",
    })
    const fresherDraftStatus = {
      latestSnapshotId: V2,
      publication: {
        snapshotId: V1,
        publishedAt: "2026-12-15T09:00:00Z",
      },
      hasUnpublishedChanges: true,
    }

    expect(
      reconcileSnapshotRow(row, {
        currentDraftStatus: fresherDraftStatus,
        listUpdatedAt: 100,
        roadmapUpdatedAt: 200,
      }),
    ).toEqual({
      isPublished: true,
      isLatestDraft: false,
      lastPublishedAt: "2026-12-15T09:00:00Z",
    })

    // Older roadmap read never overrides a fresher list read.
    expect(
      reconcileSnapshotRow(row, {
        currentDraftStatus: fresherDraftStatus,
        listUpdatedAt: 300,
        roadmapUpdatedAt: 200,
      }),
    ).toEqual({
      isPublished: false,
      isLatestDraft: true,
      lastPublishedAt: "2026-11-18T10:00:00Z",
    })
  })
})
