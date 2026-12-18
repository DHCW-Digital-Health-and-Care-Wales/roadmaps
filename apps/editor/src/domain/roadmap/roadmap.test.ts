import { describe, expect, it } from "vitest"

import { publicationState, type RoadmapDraftStatus } from "./roadmap"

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
      label:
        "API roadmap whose draftStatus has publication null despite published=true",
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: null,
        hasUnpublishedChanges: false,
      },
      expected: { kind: "not-published" },
    },
    {
      label: "API roadmap whose published=false despite stale publication",
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: false,
      },
      expected: { kind: "not-published" },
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
