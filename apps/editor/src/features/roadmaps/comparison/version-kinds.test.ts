import { describe, expect, it } from "vitest"

import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"

import {
  kindBeside,
  type RoadmapRead,
  versionAsRead,
  versionUnread,
} from "./version-kinds"

const roadmapSaying = (published: string, latest: string) => ({
  draftStatus: {
    latestSnapshotId: latest,
    publication: { snapshotId: published, publishedAt: "2027-03-18T16:30:00Z" },
    hasUnpublishedChanges: published !== latest,
  },
})

/** A version of `revision` saying what it `is`, read at `readAt`. */
const read = (
  revision: number,
  readAt: number,
  is: { isPublished?: boolean; isLatestDraft?: boolean } = {},
  roadmap: RoadmapRead = { data: null, dataUpdatedAt: 0 },
) =>
  versionAsRead(
    makeSnapshotDetail(`v${String(revision)}`, { revision, ...is }),
    readAt,
    roadmap,
  )

type Known = ReturnType<typeof read>
const kinds = (one: Known, other: Known) => [
  kindBeside(one, other),
  kindBeside(other, one),
]

describe("kindBeside (STY-278 S2, S8)", () => {
  it("keeps what each says where they agree, a version beside itself included", () => {
    const draft = read(2, 2, { isLatestDraft: true })
    expect(kinds(read(1, 1, { isPublished: true }), draft)).toEqual([
      "published",
      "latestDraft",
    ])
    expect(kindBeside(draft, read(2, 3, { isLatestDraft: true }))).toBe(
      "latestDraft",
    )
  })

  it("lets the later read say which is published, over a roadmap read before it", () => {
    const stale = { data: roadmapSaying("v1", "v2"), dataUpdatedAt: 2 }
    const fresh = read(2, 3, { isPublished: true, isLatestDraft: true }, stale)
    expect(kinds(read(1, 1, { isPublished: true }, stale), fresh)).toEqual([
      "earlier",
      "published",
    ])
  })

  it("never calls a version the latest draft beside a newer one, whichever was read first", () => {
    const both = { isPublished: true, isLatestDraft: true }
    expect(kinds(read(1, 1, both), read(2, 2, { isPublished: true }))).toEqual([
      "earlier",
      "published",
    ])
    expect(kinds(read(1, 2, { isLatestDraft: true }), read(2, 1))).toEqual([
      "earlier",
      "earlier",
    ])
  })

  it("names an unread version by its roadmap, unless the one read says otherwise", () => {
    const unread = versionUnread("v1", undefined, roadmapSaying("v1", "v1"))
    expect(kinds(unread, read(2, 2))).toEqual(["published", "earlier"])
    expect(
      kinds(unread, read(2, 2, { isPublished: true, isLatestDraft: true })),
    ).toEqual(["earlier", "published"])

    // The history has shown the unread one is older.
    const older = versionUnread("v1", 1, roadmapSaying("v3", "v1"))
    expect(kinds(older, read(2, 2))).toEqual(["earlier", "earlier"])
  })
})
