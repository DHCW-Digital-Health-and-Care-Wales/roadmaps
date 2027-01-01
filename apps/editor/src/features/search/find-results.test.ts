import { describe, expect, it } from "vitest"

import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { createTestMember } from "@/features/members/testing/test-members"

import {
  categoryNames,
  familyNames,
  type ChoiceNames,
  nameOf,
  organisationNames,
  roadmapNames,
  tagNames,
} from "./choice-names"
import type { Filters } from "./filters"
import { findResults } from "./find-results"
import { parseSearch } from "./search-query"

const first = createTestRoadmap("first", "First", { itemsLocation: "1" })
const second = createTestRoadmap("second", "Second", { itemsLocation: "2" })
const SIAN = createTestMember("Siân Letters")

const itemsOf = (
  ...items: [string, Partial<RoadmapItem>?][]
): ItemsAtRevision => ({
  revision: 1,
  items: items.map(([title, rest]) => createTestRoadmapItem(title, rest)),
})

function find(
  typed: string,
  roadmaps: readonly Roadmap[],
  items: ReadonlyMap<string, ItemsAtRevision>,
  {
    filters = {},
    organisations = TEST_ORGANISATIONS,
  }: { filters?: Filters; organisations?: typeof TEST_ORGANISATIONS } = {},
) {
  const names: ChoiceNames = {
    in: new Map([["now", nameOf({ en: "Now", cy: "Nawr" })]]),
    tag: tagNames(
      [...items.values()].flatMap((held) => held.items),
      { tags: undefined, tagsAreCurrent: false },
    ),
    for: organisationNames(organisations),
    family: familyNames(roadmaps, undefined),
    category: categoryNames(roadmaps, undefined),
    lead: new Map(),
    is: new Map(),
    missing: new Map(),
    roadmap: roadmapNames(roadmaps),
  }
  const found = findResults(
    {
      roadmaps,
      items,
      members: [SIAN],
      leadIdsOf: ({ id }) => (id === "first" ? [SIAN.personId] : []),
    },
    { query: parseSearch(typed), language: "en", filters, names },
  )
  return {
    ...found,
    titles: found.items.map(
      ({ subject }) => `${subject.roadmap.id}: ${subject.item.title.en}`,
    ),
    offered: found.offers.map(({ key, id, count }) => [key, id, count]),
  }
}

describe("What the words find", () => {
  const items = new Map([
    ["2", itemsOf(["Letters by post"])],
    ["1", itemsOf(["Letters by email"])],
    ["gone", itemsOf(["Letters by pigeon"])],
  ])

  it("finds equals in the roadmaps list's order, and nothing of a roadmap it doesn't list", () => {
    expect(find("letters", [first, second], items).titles).toEqual([
      "first: Letters by email",
      "second: Letters by post",
    ])
    expect(find("letters", [second, first], items)).toMatchObject({
      total: 3,
      titles: ["second: Letters by post", "first: Letters by email"],
    })
  })

  it("names an item's roadmap as the list last gave it, though its items are held", () => {
    find("letters", [first], items)
    const renamed = { ...first, title: { en: "Renamed", cy: "" } }
    expect(
      find("letters", [renamed], items).items[0]?.subject.roadmap.title.en,
    ).toBe("Renamed")
  })

  it("finds a roadmap's items as they are once it is read again", () => {
    find("letters", [first], items)
    const again = new Map([...items, ["1", itemsOf(["Texts"])]])
    expect(find("letters", [first], again).titles).toEqual([])
    expect(find("texts", [first], again).titles).toEqual(["first: Texts"])
  })

  it("offers the nearest word only where no kind has anything", () => {
    expect(find("lettrs", [first], items).nearest).toMatchObject({
      search: "letters",
    })
    expect(find("sian", [first], items).nearest).toBeNull()
  })
})

describe("What the filters leave (STY-322)", () => {
  const cyber = { id: "cyber", en: "Cyber security", cy: "Seiberddiogelwch" }
  const email = { id: "email", en: "Email", cy: "E-bost" }
  const app = {
    ...first,
    familyId: "apps",
    family: { en: "Apps", cy: "Apiau" },
    draftStatus: { hasUnpublishedChanges: true },
  } as Roadmap
  const booking = { ...second, published: false }
  const both = [app, booking]
  const items = new Map([
    [
      "1",
      itemsOf(
        ["Scan letters", { tags: [cyber], organisationIds: ["cavuhb"] }],
        [
          "Send letters",
          {
            tags: [email],
            placement: "later",
            organisationIds: ["national", "sbuhb"],
          },
        ],
      ),
    ],
    [
      "2",
      itemsOf([
        "Book letters",
        {
          title: { en: "Book letters", cy: "Llythyrau" },
          description: { en: "Online", cy: "Ar-lein" },
          expectedOutcome: { en: "Quicker", cy: "Cynt" },
          tags: [cyber, email],
          organisationIds: ["national"],
        },
      ]),
    ],
  ])
  const without = (typed: string, filters: Filters) =>
    find(typed, both, items, { filters }).toRemove.map(({ key, count }) => [
      key,
      count,
    ])
  const titlesFor = (filters: Filters) =>
    find("letters", both, items, { filters }).titles

  it("find either of two choices in one filter, and match every filter (S1)", () => {
    expect(titlesFor({ tag: ["cyber"] })).toEqual([
      "first: Scan letters",
      "second: Book letters",
    ])
    expect(titlesFor({ tag: ["cyber", "email"] })).toHaveLength(3)
    expect(titlesFor({ tag: ["cyber"], in: ["now"], for: ["cavuhb"] })).toEqual(
      ["first: Scan letters"],
    )
    expect(titlesFor({ tag: ["gone"] })).toEqual([])
  })

  it("say what each choice would leave with the words and the other filters (S1)", () => {
    const { leaves, all } = find("letters", both, items, {
      filters: { tag: ["cyber"], in: ["now"] },
    })
    // Another tag as well would find either, so it counts what it has of its own.
    expect([...leaves.tag]).toEqual([
      ["cyber", 2],
      ["email", 1],
    ])
    expect(leaves.in.get("later")).toBeUndefined()
    expect(leaves.for.get("cavuhb")).toBe(1)
    expect(leaves.for.get("sbuhb")).toBeUndefined()
    expect(all.for.get("sbuhb")).toBe(1)
  })

  it("leave roadmaps only where a roadmap has such a thing, and never people (S5)", () => {
    const unfiltered = find("", both, items)
    expect(unfiltered).toMatchObject({ blank: true, total: 0 })
    expect(unfiltered.leaves.tag.get("cyber")).toBe(2)

    const family = find("", both, items, { filters: { family: ["apps"] } })
    expect(family.roadmaps).toHaveLength(1)
    expect(family.titles).toHaveLength(2)
    expect(
      find("", both, items, { filters: { lead: [SIAN.personId] } }),
    ).toMatchObject({ total: 3, people: [] })
    expect(
      find("", both, items, { filters: { in: ["now"] } }).roadmaps,
    ).toEqual([])
  })

  it("list a choice that only a roadmap has, with the items it would leave (S1, S5)", () => {
    const { roadmaps, all, leaves } = find("first", both, items)
    expect(roadmaps).toHaveLength(1)
    expect([...all.family]).toEqual([["apps", 1]])
    expect([...all.lead]).toEqual([[SIAN.personId, 1]])
    expect(leaves.family.get("apps")).toBeUndefined()
  })

  it("put a roadmap published with draft changes under both, and its items with it (S5)", () => {
    const states = (is: string) => {
      const found = find("", both, items, { filters: { is: [is] } })
      return [found.roadmaps.length, found.items.length]
    }
    expect(states("published")).toEqual([1, 2])
    expect(states("not-public")).toEqual([2, 3])
    expect([...find("", both, items).leaves.is]).toEqual([
      ["published", 2],
      ["not-public", 3],
    ])
  })

  it("find what has no description, outcome, tags, organisation or Welsh (S5)", () => {
    const text = { en: "Some", cy: "Peth" }
    const whole: Partial<RoadmapItem> = {
      title: text,
      description: text,
      expectedOutcome: text,
      tags: [cyber],
      organisationIds: ["cavuhb"],
      details: { en: [], cy: [] },
    }
    const lacking = (rest: Partial<RoadmapItem>) => [
      ...find(
        "",
        [first],
        new Map([["1", itemsOf(["Any", { ...whole, ...rest }])]]),
      ).leaves.missing.keys(),
    ]
    const english = { en: "Some", cy: "" }
    const line = { text: "Some", children: [] }
    expect(lacking({})).toEqual([])
    expect(lacking({ description: null })).toEqual(["description"])
    expect(lacking({ expectedOutcome: null })).toEqual(["expected-outcome"])
    expect(lacking({ tags: [] })).toEqual(["tags"])
    expect(lacking({ organisationIds: [] })).toEqual(["organisations"])
    for (const rest of [
      { title: english },
      { description: english },
      { expectedOutcome: english },
      { details: { en: [line], cy: [] } },
    ]) {
      expect(lacking(rest as Partial<RoadmapItem>)).toEqual(["welsh"])
    }
  })

  it("are offered for a name that holds every word, in either language, with what each would find without the words (S3)", () => {
    expect(find("cyber", both, items).offered).toEqual([["tag", "cyber", 2]])
    expect(find("caerdydd", both, items).offered).toEqual([
      ["for", "cavuhb", 1],
    ])
    expect(find("apiau", both, items).offered).toEqual([["family", "apps", 2]])
    expect(find("nawr", both, items).offered).toEqual([["in", "now", 2]])
    expect(find("cyber letters", both, items).offered).toEqual([])
    // Nothing is for Hywel Dda, and what is chosen is no offer.
    expect(find("hywel", both, items).offered).toEqual([])
    expect(
      find("cyber", both, items, { filters: { tag: ["cyber"] } }).offered,
    ).toEqual([])
    // What was left out stays so, and the other filters count.
    expect(
      find("cyber -book", both, items, { filters: { in: ["now"] } }).offered,
    ).toEqual([["tag", "cyber", 1]])
  })

  it("offers an organisation by its full name or abbreviation, after those it is short for", () => {
    expect(find("cavuhb", both, items).offered).toEqual([["for", "cavuhb", 1]])
    expect(find("university", both, items).offered).toEqual([
      ["for", "sbuhb", 1],
      ["for", "cavuhb", 1],
    ])
    expect(find("wales", both, items).offered).toEqual([["for", "national", 2]])
  })

  it("name the national work a health board's filter misses, by its mark alone (S4)", () => {
    const national = (
      chosen: string[],
      organisations?: typeof TEST_ORGANISATIONS,
    ) =>
      find("", both, items, {
        filters: { for: chosen },
        ...(organisations && { organisations }),
      }).national.map(({ id, count }) => [id, count])

    expect(national(["cavuhb"])).toEqual([["national", 2]])
    // One that is for the health board as well is there already.
    expect(national(["sbuhb"])).toEqual([["national", 1]])
    expect(national(["cavuhb", "national"])).toEqual([])
    expect(national(["national"])).toEqual([])

    const marked = TEST_ORGANISATIONS.map((each) => ({
      ...each,
      shortName: { en: `${each.shortName.en} renamed`, cy: "" },
      national: each.id === "sbuhb",
    }))
    expect(national(["cavuhb"], marked)).toEqual([["sbuhb", 1]])
  })

  it("say how many results there would be without each, where together they leave none (S8)", () => {
    expect(
      without("letters", { in: ["later"], tag: ["cyber"], for: ["cavuhb"] }),
    ).toEqual([
      ["in", 1],
      ["tag", 0],
      ["for", 0],
    ])
    // The last one's removal brings the people back.
    expect(without("letters", { tag: ["gone"] })).toEqual([["tag", 4]])
    // With nothing left to ask for, there would be no results to show.
    expect(without("", { tag: ["gone"] })).toEqual([["tag", 0]])
    expect(without("letters", { tag: ["cyber"] })).toEqual([])
  })

  it("leave what has a title's words in its title, in either language (STY-326 S2)", () => {
    const withText = new Map([
      ...items,
      [
        "1",
        itemsOf(
          ["Scan letters"],
          ["Texts", { description: { en: "Not letters", cy: "" } }],
        ),
      ],
    ])
    const titled = (filters: Filters) =>
      find("", both, withText, { filters }).titles
    expect(titled({ title: ["letters"] })).toEqual([
      "first: Scan letters",
      "second: Book letters",
    ])
    expect(titled({ title: ["letters scan"] })).toEqual(["first: Scan letters"])
    expect(titled({ title: ["llythyrau", "texts"] })).toEqual([
      "first: Texts",
      "second: Book letters",
    ])
    expect(titled({ "-title": ["letters"] })).toEqual(["first: Texts"])
    // Words that look for nothing.
    expect(titled({ title: ['""'] })).toEqual([])
    expect(
      find("", both, items, { filters: { title: ["second"] } }).roadmaps,
    ).toHaveLength(1)
  })

  it("leave a roadmap and its items, or all but those (STY-326 S2, S3)", () => {
    const only = find("", both, items, { filters: { roadmap: ["2"] } })
    expect(only).toMatchObject({ total: 2, titles: ["second: Book letters"] })
    const rest = find("letters", both, items, {
      filters: { "-roadmap": ["2"] },
    })
    expect(rest.titles).toEqual(["first: Scan letters", "first: Send letters"])
    // No filter is one a person can meet.
    expect(rest.people).toEqual([])
  })

  it("leave out what has any of the choices left out, and keep what has none (STY-326 S3)", () => {
    expect(titlesFor({ "-tag": ["cyber"] })).toEqual(["first: Send letters"])
    expect(titlesFor({ "-tag": ["cyber", "email"] })).toEqual([])
    expect(titlesFor({ tag: ["email"], "-in": ["later"] })).toEqual([
      "second: Book letters",
    ])
    // Roadmaps have no tags, so none is left out by one.
    const { roadmaps, leaves } = find("", both, items, {
      filters: { "-tag": ["cyber"] },
    })
    expect(roadmaps).toHaveLength(2)
    expect([...leaves.tag]).toEqual([["email", 1]])
  })

  it("say how many there would be without one left out, a title or a roadmap (STY-326)", () => {
    expect(without("letters", { tag: ["cyber"], "-tag": ["cyber"] })).toEqual([
      ["tag", 1],
      ["-tag", 2],
    ])
    expect(without("letters", { roadmap: ["1"], title: ["book"] })).toEqual([
      ["roadmap", 1],
      ["title", 2],
    ])
  })

  it("offer no national work that is left out (STY-326 S3)", () => {
    expect(
      find("", both, items, {
        filters: { for: ["cavuhb"], "-for": ["national"] },
      }).national,
    ).toEqual([])
  })

  it("finds nothing, and offers nothing, while a filter can't be told", () => {
    const found = findResults(
      {
        roadmaps: both,
        items,
        members: [SIAN],
        leadIdsOf: () => [],
      },
      {
        query: parseSearch("cyber"),
        language: "en",
        filters: {},
        names: {
          in: new Map(),
          tag: tagNames(
            [...items.values()].flatMap((held) => held.items),
            { tags: undefined, tagsAreCurrent: false },
          ),
          for: new Map(),
          family: new Map(),
          category: new Map(),
          lead: new Map(),
          is: new Map(),
          missing: new Map(),
          roadmap: new Map(),
        },
        waiting: true,
      },
    )
    expect(found).toMatchObject({ total: 0, offers: [], nearest: null })
  })
})
