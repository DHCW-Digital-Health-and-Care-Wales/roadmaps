import { describe, expect, it } from "vitest"

import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"

import {
  kindBeside,
  type RoadmapRead,
  versionAsRead,
  versionUnread,
} from "./version-kinds"

const publishedAt = (day: number) => `2027-03-0${String(day)}T16:30:00Z`

/** A roadmap whose latest draft is `latest`, and `published` the version published. */
const roadmapSaying = (published: string, day: number, latest: string) => ({
  draftStatus: {
    latestSnapshotId: latest,
    publication: { snapshotId: published, publishedAt: publishedAt(day) },
    hasUnpublishedChanges: published !== latest,
  },
})

/** A version of `revision`, published on `day` if it says it is the published one. */
const read = (
  revision: number,
  {
    day,
    isLatestDraft = false,
  }: { day?: number; isLatestDraft?: boolean } = {},
  roadmap: RoadmapRead = { data: null, dataUpdatedAt: 0 },
) =>
  versionAsRead(
    makeSnapshotDetail(`v${String(revision)}`, {
      revision,
      isLatestDraft,
      isPublished: day !== undefined,
      lastPublishedAt: day === undefined ? null : publishedAt(day),
    }),
    2,
    roadmap,
  )

type Known = ReturnType<typeof read>
const kinds = (one: Known, other: Known) => [
  kindBeside(one, other),
  kindBeside(other, one),
]

describe("kindBeside (STY-278 S2, S8)", () => {
  it("keeps what each says where they agree, a version beside itself included", () => {
    const draft = read(2, { isLatestDraft: true })
    expect(kinds(read(1, { day: 1 }), draft)).toEqual([
      "published",
      "latestDraft",
    ])
    expect(kindBeside(draft, draft)).toBe("latestDraft")
  })

  it("calls only the one published last the published one, where both say they are", () => {
    expect(
      kinds(read(1, { day: 1 }), read(2, { day: 2, isLatestDraft: true })),
    ).toEqual(["earlier", "published"])
    // The older one, published again.
    expect(kinds(read(1, { day: 3 }), read(2, { day: 2 }))).toEqual([
      "published",
      "earlier",
    ])
    // The first as a roadmap read after it says.
    const roadmap = { data: roadmapSaying("v1", 1, "v2"), dataUpdatedAt: 3 }
    expect(
      kinds(read(1, {}, roadmap), read(2, { day: 2, isLatestDraft: true })),
    ).toEqual(["earlier", "published"])
  })

  it("never calls a version the latest draft beside a newer one", () => {
    expect(
      kinds(read(1, { day: 1, isLatestDraft: true }), read(2, { day: 2 })),
    ).toEqual(["earlier", "published"])
    expect(kinds(read(1, { isLatestDraft: true }), read(2))).toEqual([
      "earlier",
      "earlier",
    ])
  })

  it("weighs a version against every other it is shown with (STY-282)", () => {
    const published = read(1, { day: 1, isLatestDraft: true })
    const publishedSince = read(2, { day: 2 })
    expect(kindBeside(published, read(3), publishedSince)).toBe("earlier")
    expect(kindBeside(publishedSince, published, read(3))).toBe("published")
  })

  it("names an unread version by its roadmap, unless the one read says otherwise", () => {
    const unread = versionUnread("v1", undefined, roadmapSaying("v1", 1, "v1"))
    expect(kinds(unread, read(2))).toEqual(["published", "earlier"])
    expect(kinds(unread, read(2, { day: 2, isLatestDraft: true }))).toEqual([
      "earlier",
      "published",
    ])
    expect(
      kindBeside(
        versionUnread("v1", undefined, roadmapSaying("v3", 1, "v1")),
        read(2, { isLatestDraft: true }),
      ),
    ).toBe("earlier")

    // The history has shown the unread one is older.
    const older = versionUnread("v1", 1, roadmapSaying("v3", 1, "v1"))
    expect(kinds(older, read(2))).toEqual(["earlier", "earlier"])
  })
})
