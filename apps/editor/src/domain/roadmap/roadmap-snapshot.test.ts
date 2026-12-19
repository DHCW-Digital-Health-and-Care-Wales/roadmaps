import { describe, expect, it } from "vitest"

import {
  otherPublishedSnapshotId,
  resolveSnapshotStatus,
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
