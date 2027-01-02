import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import {
  choicesOf,
  type ChoiceName,
  leadNames,
  nameOf,
  roadmapNames,
  tagNames,
  toldApart,
} from "./choice-names"

const called = (en: string, rest: Partial<ChoiceName> = {}) =>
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

describe("toldApart (STY-326 S4)", () => {
  const apartIn = (
    names: ReadonlyMap<string, ChoiceName>,
    language: "en" | "cy",
  ) =>
    Object.fromEntries(
      [...toldApart(names, language)].flatMap(([id, { apart }]) =>
        apart ? [[id, [apart.text, apart.language]]] : [],
      ),
    )
  const app = createTestRoadmap("app", "App", {
    title: { en: "App", cy: "Ap" },
  })
  const booking = createTestRoadmap("booking", "Booking")

  it("tells one Welsh name from another by the English, only where both are Welsh", () => {
    const tags = new Map([
      ["a", nameOf({ en: "Cyber security", cy: "Seiber" })],
      ["b", nameOf({ en: "Cyber skills", cy: "Seiber" })],
      ["c", nameOf({ en: "Email", cy: "E-bost" })],
      // Retired, which its label says already.
      ["d", nameOf({ en: "Cyber", cy: "Seiber" }, { retired: true })],
    ])
    expect(apartIn(tags, "en")).toEqual({})
    expect(apartIn(tags, "cy")).toEqual({
      a: ["Cyber security", "en"],
      b: ["Cyber skills", "en"],
    })
  })

  it("tells people by what they lead, and by number where that is the same", () => {
    const people = ["a", "b", "c"].map((personId) => ({
      personId,
      displayName: "Siân",
    }))
    const [a, b] = people
    if (!a || !b) throw new Error("No people")
    const names = leadNames([a, b], ({ id }) => (id === "app" ? [a] : []), [
      app,
      booking,
    ])
    expect(apartIn(names, "cy")).toEqual({ a: ["Ap", "cy"] })
    expect(
      apartIn(
        leadNames(people, () => [], []),
        "en",
      ),
    ).toEqual({
      a: ["1", "en"],
      b: ["2", "en"],
      c: ["3", "en"],
    })
  })

  it("tells roadmaps by their short name, or else by their address", () => {
    const pair = (shortName?: string) =>
      roadmapNames([
        { ...booking, itemsLocation: "1", shortName },
        { ...booking, itemsLocation: "2", id: "booking-2", shortName: "B2" },
      ])
    expect(apartIn(pair("B1"), "en")).toEqual({
      1: ["B1", "en"],
      2: ["B2", "en"],
    })
    expect(apartIn(pair("B2"), "en")).toEqual({
      1: ["booking", "en"],
      2: ["booking-2", "en"],
    })
  })
})
