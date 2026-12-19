import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "./testing/test-roadmap"
import { createTestRoadmapItem } from "./testing/test-roadmap-item"
import {
  applyPublicationUpdate,
  flattenSnapshotPages,
  otherPublishedSnapshotId,
  publicSnapshotItemCount,
  reconcileSnapshotRow,
  resolveSnapshotStatus,
  shouldApplyPublicationUpdate,
  snapshotKind,
  type RoadmapSnapshotMetadata,
} from "./roadmap-snapshot"

const V1 = "019b0000-0000-7000-8000-000000001001"
const V2 = "019b0000-0000-7000-8000-000000001002"
const V3 = "019b0000-0000-7000-8000-000000001003"

describe("snapshotKind (STY-250 D2, D3)", () => {
  it.each([
    {
      label: "published latest draft resolves to published (never latestDraft)",
      isPublished: true,
      isLatestDraft: true,
      expected: "published",
    },
    {
      label: "older active publication resolves to published",
      isPublished: true,
      isLatestDraft: false,
      expected: "published",
    },
    {
      label: "unpublished newest save resolves to latestDraft",
      isPublished: false,
      isLatestDraft: true,
      expected: "latestDraft",
    },
    {
      label: "earlier non-active snapshot resolves to earlier",
      isPublished: false,
      isLatestDraft: false,
      expected: "earlier",
    },
  ] as const)("$label", ({ isPublished, isLatestDraft, expected }) => {
    expect(snapshotKind({ isPublished, isLatestDraft })).toBe(expected)
  })
})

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

describe("snapshot history helpers (STY-188 D14)", () => {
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
        snapshotUpdatedAt: 100,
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
        snapshotUpdatedAt: 300,
        roadmapUpdatedAt: 200,
      }),
    ).toEqual({
      isPublished: false,
      isLatestDraft: true,
      lastPublishedAt: "2026-11-18T10:00:00Z",
    })
  })
})

describe("publication summary and precedence helpers (STY-218 D3, D6)", () => {
  it("counts only placed items as public items", () => {
    expect(publicSnapshotItemCount([])).toBe(0)
    expect(
      publicSnapshotItemCount([
        createTestRoadmapItem("Unplaced", {
          id: "i1",
          placement: null,
          writtenHorizon: "Soon",
        }),
      ]),
    ).toBe(0)
    expect(
      publicSnapshotItemCount([
        createTestRoadmapItem("Now item", { id: "i1", placement: "now" }),
        createTestRoadmapItem("Unplaced", { id: "i2", placement: null }),
        createTestRoadmapItem("Later item", { id: "i3", placement: "later" }),
      ]),
    ).toBe(2)
  })

  it("lets a later publication take precedence over an older or replayed update", () => {
    const olderPublished = createTestRoadmap("r1", "NHS Wales App", {
      published: true,
      draftStatus: {
        latestSnapshotId: V2,
        publication: { snapshotId: V1, publishedAt: "2026-12-15T09:00:00Z" },
        hasUnpublishedChanges: true,
      },
    })
    const laterPublished = createTestRoadmap("r1", "NHS Wales App", {
      published: true,
      draftStatus: {
        latestSnapshotId: V2,
        publication: { snapshotId: V2, publishedAt: "2026-12-15T09:05:00Z" },
        hasUnpublishedChanges: false,
      },
    })
    const unpublished = createTestRoadmap("r1", "NHS Wales App", {
      published: false,
      draftStatus: {
        latestSnapshotId: V2,
        publication: null,
        hasUnpublishedChanges: true,
      },
    })

    expect(
      shouldApplyPublicationUpdate(undefined, olderPublished, {
        replayed: false,
      }),
    ).toBe(true)
    expect(
      shouldApplyPublicationUpdate(olderPublished, laterPublished, {
        replayed: false,
      }),
    ).toBe(true)
    expect(
      shouldApplyPublicationUpdate(laterPublished, olderPublished, {
        replayed: true,
      }),
    ).toBe(false)
    expect(
      shouldApplyPublicationUpdate(laterPublished, olderPublished, {
        replayed: false,
      }),
    ).toBe(false)
    // A replayed unpublish never clobbers a later or substituted server publication,
    // compared using server-issued timestamps/IDs (never the browser clock).
    expect(
      shouldApplyPublicationUpdate(laterPublished, unpublished, {
        replayed: true,
        expectedPublishedAt: "2026-12-15T09:00:00Z",
        expectedPublishedSnapshotId: V1,
      }),
    ).toBe(false)
    expect(
      shouldApplyPublicationUpdate(laterPublished, unpublished, {
        replayed: true,
      }),
    ).toBe(false)
    // A replayed unpublish whose server publication still matches applies; a fresh
    // non-replayed unpublish applies unconditionally.
    expect(
      shouldApplyPublicationUpdate(laterPublished, unpublished, {
        replayed: false,
        expectedPublishedAt: "2026-12-15T09:00:00Z",
        expectedPublishedSnapshotId: V1,
      }),
    ).toBe(true)
    expect(
      shouldApplyPublicationUpdate(laterPublished, unpublished, {
        replayed: true,
        expectedPublishedAt: "2026-12-15T09:05:00Z",
        expectedPublishedSnapshotId: V2,
      }),
    ).toBe(true)
    // Same timestamp but substituted snapshotId still refuses replayed clobber.
    expect(
      shouldApplyPublicationUpdate(laterPublished, unpublished, {
        replayed: true,
        expectedPublishedAt: "2026-12-15T09:05:00Z",
        expectedPublishedSnapshotId: V1,
      }),
    ).toBe(false)

    const other = createTestRoadmap("r2", "Other")
    expect(
      applyPublicationUpdate([laterPublished, other], olderPublished, {
        replayed: true,
      }),
    ).toEqual([laterPublished, other])
    expect(
      applyPublicationUpdate([olderPublished, other], laterPublished, {
        replayed: false,
      }),
    ).toEqual([laterPublished, other])
  })
})
