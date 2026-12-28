import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import { createI18n } from "@/i18n"

import { comparedVersions } from "./compared-versions"

const { t } = createI18n()

/** A version saved at `seconds` past 16:20, as read at `readAt`. */
function read(
  id: string,
  readAt: number,
  { seconds = 0, isPublished = false, isLatestDraft = false } = {},
) {
  return {
    snapshot: makeSnapshotDetail(id, {
      createdAt: new Date(2027, 2, 18, 16, 20, seconds).toISOString(),
      isPublished,
      isLatestDraft,
    }),
    query: { dataUpdatedAt: readAt },
  }
}

const NO_ROADMAP = { data: null, dataUpdatedAt: 0 }

describe("comparedVersions (STY-278 S2)", () => {
  it("tells apart two versions saved in one minute, and gives a version compared with itself no closer a time", () => {
    const one = read("one", 1, { seconds: 15 })
    const other = read("other", 1, { seconds: 42 })
    const times = (versions: Parameters<typeof comparedVersions>[0]) =>
      comparedVersions(versions, NO_ROADMAP, t).map(
        ({ savedTime }) => savedTime,
      )
    expect(times([one, other])).toEqual([
      "18 March 2027, 16:20:15",
      "18 March 2027, 16:20:42",
    ])
    expect(times([one, one])).toEqual([
      "18 March 2027, 16:20",
      "18 March 2027, 16:20",
    ])
  })

  it("lets the later read say which is published, where one read earlier still says it is", () => {
    const stale = read("one", 1, { isPublished: true })
    const fresh = read("other", 3, { isPublished: true, isLatestDraft: true })
    const kinds = (roadmap: Parameters<typeof comparedVersions>[1]) =>
      comparedVersions([stale, fresh], roadmap, t).map(({ kind }) => kind)
    expect(kinds(NO_ROADMAP)).toEqual(["earlier", "published"])

    // A roadmap read in between still says the first is.
    const between = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      draftStatus: {
        latestSnapshotId: "other",
        publication: { snapshotId: "one", publishedAt: "2027-03-18T16:30:00Z" },
        hasUnpublishedChanges: true,
      },
    })
    expect(kinds({ data: between, dataUpdatedAt: 2 })).toEqual([
      "earlier",
      "published",
    ])
  })

  it("keeps what each read says where they agree", () => {
    const published = read("one", 1, { isPublished: true })
    const draft = read("other", 2, { isLatestDraft: true })
    expect(
      comparedVersions([published, draft], NO_ROADMAP, t).map(
        ({ kind }) => kind,
      ),
    ).toEqual(["published", "latestDraft"])
  })
})
