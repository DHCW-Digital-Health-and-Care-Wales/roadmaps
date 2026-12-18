import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "./testing/test-roadmap"
import {
  publicationState,
  type RoadmapDraftStatus,
  withPublished,
} from "./roadmap"

const SNAP_1 = "0190f1c2-0000-7000-8000-000000000001"
const SNAP_2 = "0190f1c2-0000-7000-8000-000000000002"
const PUBLISHED_AT = "2026-12-10T12:00:00Z"

describe("publicationState (STY-228)", () => {
  it.each<{
    readonly label: string
    readonly published: boolean
    readonly draftStatus?: RoadmapDraftStatus
    readonly expected: ReturnType<typeof publicationState>
  }>([
    {
      label: "published Google Sheets roadmap (draftStatus omitted)",
      published: true,
      expected: undefined,
    },
    {
      label: "unpublished Google Sheets roadmap (draftStatus omitted)",
      published: false,
      expected: { kind: "not-published" },
    },
    {
      label: "unpublished API roadmap (publication null)",
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: null,
        hasUnpublishedChanges: false,
      },
      expected: { kind: "not-published" },
    },
    {
      label: "published roadmap without snapshot publication metadata yet",
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: null,
        hasUnpublishedChanges: false,
      },
      expected: undefined,
    },
    {
      label: "published API roadmap up to date with shared draft (3A1)",
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: false,
      },
      expected: { kind: "up-to-date", publishedAt: PUBLISHED_AT },
    },
    {
      label:
        "published API roadmap with unpublished shared-draft changes (3A2/3A3)",
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_2,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: true,
      },
      expected: { kind: "draft-ahead", publishedAt: PUBLISHED_AT },
    },
  ])("classifies $label", ({ published, draftStatus, expected }) => {
    expect(publicationState({ published, draftStatus })).toEqual(expected)
  })
})

describe("withPublished (STY-228)", () => {
  it("clears API draftStatus.publication and hasUnpublishedChanges on unpublish", () => {
    const roadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_2,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: true,
      },
    })
    expect(withPublished(roadmap, false)).toEqual({
      ...roadmap,
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_2,
        publication: null,
        hasUnpublishedChanges: false,
      },
    })
  })

  it("sets published without inventing draftStatus in Google Sheets mode", () => {
    const roadmap = createTestRoadmap("producta", "Product A roadmap", {
      published: true,
    })
    expect(withPublished(roadmap, false)).toEqual({
      ...roadmap,
      published: false,
    })
    expect(withPublished(roadmap, false).draftStatus).toBeUndefined()
  })

  it("keeps existing draftStatus when setting published=true", () => {
    const roadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: null,
        hasUnpublishedChanges: false,
      },
    })
    expect(withPublished(roadmap, true)).toEqual({
      ...roadmap,
      published: true,
    })
  })
})
