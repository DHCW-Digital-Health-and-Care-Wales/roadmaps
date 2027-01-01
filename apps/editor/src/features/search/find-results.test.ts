import { describe, expect, it } from "vitest"

import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { createTestMember } from "@/features/members/testing/test-members"

import { findResults } from "./find-results"
import { parseSearch } from "./search-query"

const first = createTestRoadmap("first", "First", { itemsLocation: "1" })
const second = createTestRoadmap("second", "Second", { itemsLocation: "2" })

const itemsOf = (...titles: string[]): ItemsAtRevision => ({
  revision: 1,
  items: titles.map((title) => createTestRoadmapItem(title)),
})

function find(
  typed: string,
  roadmaps: readonly Roadmap[],
  items: ReadonlyMap<string, ItemsAtRevision>,
) {
  const found = findResults(
    { roadmaps, items, members: [createTestMember("Siân Letters")] },
    parseSearch(typed),
    "en",
  )
  return {
    ...found,
    titles: found.items.map(
      ({ subject }) => `${subject.roadmap.id}: ${subject.item.title.en}`,
    ),
  }
}

describe("findResults", () => {
  const items = new Map([
    ["2", itemsOf("Letters by post")],
    ["1", itemsOf("Letters by email")],
    ["gone", itemsOf("Letters by pigeon")],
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
    const again = new Map([...items, ["1", itemsOf("Texts")]])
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
