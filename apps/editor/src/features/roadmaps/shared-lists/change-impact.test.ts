import { describe, expect, it } from "vitest"

import {
  RETIRED_CATEGORY,
  TESTS_SCANS_AND_RESULTS,
} from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

import {
  affectsNothing,
  membersImpact,
  namesEvery,
  notFoundNotice,
  usageImpact,
} from "./change-impact"

/** A roadmap whose slug is not where its items are kept, which the API's ids name. */
const roadmap = (id: string, published: boolean) =>
  createTestRoadmap(id, id, { itemsLocation: `uuid-of-${id}`, published })
const a = roadmap("a", false)
const b = roadmap("b", true)
const c = roadmap("c", true)

describe("usageImpact (STY-248 D7, D12)", () => {
  it("puts each roadmap in one group by the ids alone, whatever its `published`", () => {
    const impact = usageImpact(
      {
        draftRoadmapIds: ["uuid-of-a", "uuid-of-b"],
        publishedRoadmapIds: ["uuid-of-a", "uuid-of-c"],
      },
      [a, b, c],
    )

    expect(impact.published).toEqual({ roadmaps: [a, c], others: 0 })
    expect(impact.unpublished).toEqual({ roadmaps: [b], others: 0 })
    expect(impact.usage).toEqual({ drafts: 2, notInDraft: new Set([c]) })
  })

  it("counts an id no roadmap has in the group it belongs to, never matching a slug", () => {
    const impact = usageImpact(
      { draftRoadmapIds: ["a", "x"], publishedRoadmapIds: ["x", "y", "b"] },
      [a, b, c],
    )

    expect(impact.published).toEqual({ roadmaps: [], others: 3 })
    expect(impact.unpublished).toEqual({ roadmaps: [], others: 1 })
    expect(affectsNothing(impact)).toBe(false)
  })

  it("keeps an organisation's item counts as they came, never added up", () => {
    const itemCounts = { drafts: 4, published: 3 }

    expect(
      usageImpact(
        {
          draftRoadmapIds: ["uuid-of-a"],
          publishedRoadmapIds: ["uuid-of-a"],
          itemCounts,
        },
        [a],
      ).usage?.items,
    ).toEqual(itemCounts)
  })

  it("affects nothing when nothing uses the entry", () => {
    expect(
      affectsNothing(
        usageImpact({ draftRoadmapIds: [], publishedRoadmapIds: [] }, [a]),
      ),
    ).toBe(true)
  })
})

describe("namesEvery", () => {
  it.each([
    [["uuid-of-a"], ["uuid-of-b"], true],
    [["uuid-of-a", "uuid-of-x"], [], false],
    [[], ["a"], false],
  ])("of drafts %j and published %j is %s", (drafts, published, expected) => {
    expect(
      namesEvery({ draftRoadmapIds: drafts, publishedRoadmapIds: published }, [
        a,
        b,
      ]),
    ).toBe(expected)
  })
})

describe("membersImpact", () => {
  it("splits a spreadsheet's roadmaps by whether each is published", () => {
    expect(membersImpact([a, b, c])).toEqual({
      published: { roadmaps: [b, c], others: 0 },
      unpublished: { roadmaps: [a], others: 0 },
      usage: null,
    })
  })
})

describe("notFoundNotice (STY-276 S5)", () => {
  const GONE = {
    kind: "gone",
    messageKey: "roadmaps.families.categories.gone",
  }

  it.each([
    [
      "retired since",
      [TESTS_SCANS_AND_RESULTS, RETIRED_CATEGORY],
      { kind: "retiredMeanwhile", name: RETIRED_CATEGORY.name },
    ],
    ["reinstated since, too", [{ ...RETIRED_CATEGORY, retiredAt: null }], GONE],
    ["no longer listed", [TESTS_SCANS_AND_RESULTS], GONE],
    ["in a list that wasn't read again", null, GONE],
  ])("says what became of an entry %s", (_what, readAgain, notice) => {
    expect(
      notFoundNotice("categories", RETIRED_CATEGORY.id, readAgain),
    ).toEqual(notice)
  })
})
