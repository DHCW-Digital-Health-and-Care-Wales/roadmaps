import { describe, expect, it } from "vitest"

import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import { choicesOf, type FilterName, nameOf, tagNames } from "./filter-names"

const called = (en: string, rest: Partial<FilterName> = {}) =>
  nameOf({ en, cy: "" }, rest)

describe("tagNames (S7)", () => {
  const cyber = { id: "cyber", en: "Cyber", cy: "Seiber" }
  const old = { id: "old", en: "Old tag", cy: "Hen dag" }
  const items = [createTestRoadmapItem("Any", { tags: [old, cyber] })]

  it("names the tags on the items, and marks those the list no longer has as retired", () => {
    const names = tagNames(items, { tags: [cyber], tagsAreCurrent: true })
    expect(names.get("cyber")).toMatchObject({ name: { en: "Cyber" } })
    expect(names.get("cyber")?.retired).toBe(false)
    expect(names.get("old")?.retired).toBe(true)
  })

  it.each([
    ["the list isn't read", { tags: undefined, tagsAreCurrent: true }],
    [
      "the list is older than the items",
      { tags: [cyber], tagsAreCurrent: false },
    ],
    ["no list of them is kept", { tags: null, tagsAreCurrent: true }],
  ])("marks none as retired while %s", (_name, lists) => {
    expect(tagNames(items, lists).get("old")?.retired).toBe(false)
  })
})

describe("choicesOf", () => {
  const names = new Map([
    ["nation", called("Wales", { national: true })],
    ...["h", "g", "f", "e", "d", "c", "b", "a"].map(
      (id) => [id, called(id.toUpperCase())] as const,
    ),
    ["unused", called("Unused")],
  ])
  const all = new Map([
    ...["a", "b", "c", "d", "e", "f", "g"].map(
      (id, at) => [id, at + 1] as const,
    ),
    ["h", 1],
    ["nation", 20],
    ["unnamed", 30],
  ] as const)

  it("lists those the items have by name, a national organisation first, and the most used to begin with", () => {
    const { first, every } = choicesOf("for", names, all, [], "en")
    expect(every).toEqual(["nation", "a", "b", "c", "d", "e", "f", "g", "h"])
    expect(first).toEqual(["nation", "c", "d", "e", "f", "g"])
  })

  it("keeps in the short list what is chosen or just unticked, known or not", () => {
    const { first } = choicesOf("for", names, all, ["a", "gone"], "en")
    expect(first).toEqual(["nation", "a", "c", "d", "e", "f", "g", "gone"])
  })

  it("keeps the horizons' own order, whatever they have", () => {
    const horizons = new Map([
      ["now", called("Now")],
      ["later", called("Later")],
      ["done", called("Done")],
    ])
    expect(choicesOf("in", horizons, new Map(), [], "en").first).toEqual([
      "now",
      "later",
      "done",
    ])
  })
})
