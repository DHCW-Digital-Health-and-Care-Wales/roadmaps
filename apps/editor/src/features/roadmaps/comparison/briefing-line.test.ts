import { describe, expect, it } from "vitest"

import { compareVersions } from "@/domain/roadmap/compare-versions"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import { createI18n, type Language } from "@/i18n"

import { briefingOf } from "./briefing"
import { briefingLine } from "./briefing-line"

/** What happened to one item: where it was and is, `null` for nowhere, and an edit. */
type Change = readonly [
  from: RoadmapPlacement | null,
  to: RoadmapPlacement | null,
  edited?: "edited",
]

/** The line for some changes, with `reordered` places and perhaps new product details. */
function writtenLineFor(
  changes: readonly Change[],
  {
    details = false,
    reordered = [],
    language = "en",
  }: {
    details?: boolean
    reordered?: readonly RoadmapPlacement[]
    language?: Language
  } = {},
) {
  const item = (id: string, placement: RoadmapPlacement, title = id) =>
    createTestRoadmapItem(title, { id, placement })
  const older: RoadmapItem[] = []
  const newer: RoadmapItem[] = []
  for (const [at, [from, to, edited]] of changes.entries()) {
    const id = `item-${String(at)}`
    if (from) older.push(item(id, from))
    if (to) newer.push(item(id, to, edited ? "Renamed" : id))
  }
  for (const place of reordered) {
    const [one, other] = [item(`${place}-1`, place), item(`${place}-2`, place)]
    older.push(one, other)
    newer.push(other, one)
  }
  const from = makeSnapshotDetail("older", { revision: 1, items: older })
  const to = makeSnapshotDetail("newer", { revision: 2, items: newer })
  const roadmap = details
    ? { ...to.roadmap, productLead: "Someone else" }
    : to.roadmap
  return briefingLine(
    briefingOf(
      compareVersions(
        { snapshot: from, readAt: 1 },
        { snapshot: { ...to, roadmap }, readAt: 2 },
      ),
    ),
    createI18n({ language }).t,
  )
}

/** `writtenLineFor`, each space a plain one. */
function lineFor(...changes: Parameters<typeof writtenLineFor>) {
  return writtenLineFor(...changes).replaceAll("\u00a0", " ")
}

/** The six moved, one added and one removed of the story's first scenario. */
const SIX_MOVED: readonly Change[] = [
  ["now", "recently-delivered", "edited"],
  ["now", "not-doing", "edited"],
  ["next", "now", "edited"],
  ["next", "now", "edited"],
  ["later", "next", "edited"],
  ["now", "later"],
  [null, "later"],
  ["next", null],
]

describe("briefingLine (STY-279 S1)", () => {
  it("keeps each number on one line with the word after it", () => {
    expect(writtenLineFor(SIX_MOVED)).toBe(
      "6\u00a0items moved (1\u00a0to Recently delivered, 1\u00a0to Not doing), 1\u00a0added and 1\u00a0removed. 5\u00a0of the moved items were also edited.",
    )
  })

  it.each<{
    line: string
    changes?: readonly Change[]
    details?: boolean
    reordered?: readonly RoadmapPlacement[]
  }>([
    {
      changes: SIX_MOVED,
      details: true,
      line: "6 items moved (1 to Recently delivered, 1 to Not doing), 1 added, 1 removed and the product details edited. 5 of the moved items were also edited.",
    },
    {
      changes: [["now", "not-doing", "edited"]],
      line: "1 item moved (to Not doing). The moved item was also edited.",
    },
    {
      changes: [
        ["not-doing", "now", "edited"],
        ["recently-delivered", "not-doing"],
        ["recently-delivered", "delivered-this-year"],
      ],
      line: "3 items moved (1 from Not doing, 1 to Not doing). 1 of the moved items was also edited.",
    },
    {
      changes: [
        ["now", "next", "edited"],
        ["later", "next", "edited"],
      ],
      line: "2 items moved. Both moved items were also edited.",
    },
    {
      changes: [
        ["now", "next", "edited"],
        ["now", "next", "edited"],
        ["now", "next", "edited"],
        ["now", "now", "edited"],
      ],
      line: "3 items moved and 1 edited. All 3 moved items were also edited.",
    },
    {
      changes: [
        [null, "not-doing"],
        [null, "now"],
        ["now", null],
        ["now", "now", "edited"],
      ],
      line: "2 items added (1 to Not doing), 1 removed and 1 edited.",
    },
    {
      changes: [
        ["now", null],
        ["now", null],
      ],
      line: "2 items removed.",
    },
    {
      changes: [["now", "now", "edited"]],
      reordered: ["next"],
      line: "1 item edited and the order of items in Next changed.",
    },
    { details: true, line: "The product details were edited." },
    { reordered: ["now"], line: "The order of items in Now changed." },
    {
      changes: [[null, "now"]],
      details: true,
      reordered: ["recently-delivered", "now", "later"],
      line: "1 item added, the product details edited and the order of items in Recently delivered, Now and Later changed.",
    },
  ])("says $line", ({ line, changes = [], ...others }) => {
    expect(lineFor(changes, others)).toBe(line)
  })
})

describe("briefingLine in Welsh (STY-279 S6)", () => {
  const inWelsh = (
    changes: readonly Change[],
    others: Parameters<typeof lineFor>[1] = {},
  ) => lineFor(changes, { ...others, language: "cy" })

  it("puts each kind of change after its own verb, with a or ac to suit it", () => {
    expect(inWelsh(SIX_MOVED, { details: true })).toBe(
      "Symudwyd 6 eitem (1 i Wedi'u cyflawni'n ddiweddar, 1 i Ddim yn bwrw ymlaen), ychwanegwyd 1, tynnwyd 1 a golygwyd manylion y cynnyrch. Cafodd 5 o'r eitemau a symudwyd eu golygu hefyd.",
    )
    expect(
      inWelsh([
        ["now", "next"],
        [null, "not-doing"],
      ]),
    ).toBe("Symudwyd 1 eitem ac ychwanegwyd 1 (o dan Ddim yn bwrw ymlaen).")
    expect(
      inWelsh([
        [null, "now"],
        ["now", null],
      ]),
    ).toBe("Ychwanegwyd 1 eitem a thynnwyd 1.")
  })

  it.each([
    [1, "Cafodd yr eitem a symudwyd ei golygu hefyd."],
    [2, "Cafodd y ddwy eitem a symudwyd eu golygu hefyd."],
    [3, "Cafodd pob un o'r 3 eitem a symudwyd ei golygu hefyd."],
  ])("counts %i moved and edited", (count, sentence) => {
    const moved = Array.from({ length: count }, (): Change => [
      "now",
      "next",
      "edited",
    ])
    expect(inWelsh(moved)).toBe(`Symudwyd ${String(count)} eitem. ${sentence}`)
  })

  // A new name that starts with, say, c or d would need its first letter changed here.
  it.each<[RoadmapPlacement, string]>([
    ["now", "Wedi'u cyflawni'n ddiweddar a Nawr"],
    ["next", "Wedi'u cyflawni'n ddiweddar a Nesaf"],
    ["later", "Wedi'u cyflawni'n ddiweddar a Hwyrach"],
    [
      "delivered-this-year",
      "Wedi'u cyflawni'n ddiweddar ac Wedi'u cyflawni eleni",
    ],
    ["not-doing", "Wedi'u cyflawni'n ddiweddar a Ddim yn bwrw ymlaen"],
  ])("joins %s to the places before it", (place, places) => {
    expect(inWelsh([], { reordered: ["recently-delivered", place] })).toBe(
      `Newidiwyd trefn yr eitemau o dan ${places}.`,
    )
  })
})
