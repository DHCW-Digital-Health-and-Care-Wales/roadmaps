import { describe, expect, it } from "vitest"

import { removeItem } from "@/domain/roadmap/item-removal"
import { planRoadmapPublish } from "@/domain/roadmap/publish-plan"
import { type ItemValues, NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import {
  editItem,
  editRoadmap,
  matchItemChanges,
  pruneOrphanItemEdits,
  reconcileItems,
  reconcileRoadmap,
} from "./pending-changes"
import { first, roadmap, second } from "./testing/pending-changes-fixtures"

describe("matchItemChanges", () => {
  it("finds an item by its ID wherever it moved, and one without by its place and content", () => {
    let changes = editItem(NO_CHANGES, undefined, first, 0, { title: "One" })
    changes = editItem(changes, undefined, second, 1, { title: "Two" })

    const moved = matchItemChanges([second, first], changes)
    expect(moved.get(1)).toBe(changes.items[0])
    expect(moved.has(0)).toBe(false)

    const same = matchItemChanges([first, second], changes)
    expect(same.get(0)).toBe(changes.items[0])
    expect(same.get(1)).toBe(changes.items[1])
  })

  const worded = (...texts: string[]) => ({
    en: texts.map((text) => ({ text, level: 0 })),
    cy: [],
  })

  it.each<
    [
      field: string,
      held: Partial<RoadmapItem>,
      edit: ItemValues,
      written: Partial<RoadmapItem>,
    ]
  >([
    [
      "choice",
      { organisationIds: ["cavuhb"], unknownOrganisationCodes: ["CAVHB"] },
      { organisationIds: "national" },
      { organisationIds: ["national"], unknownOrganisationCodes: [] },
    ],
    [
      "tags",
      { tags: [{ id: null, en: "Patients", cy: "" }] },
      { tags: "Carers" },
      { tags: [{ id: null, en: "Carers", cy: "" }] },
    ],
    [
      "details",
      { details: worded("Follow-up appointments") },
      { details: "In person" },
      { details: worded("In person") },
    ],
  ])(
    "finds an item without an ID whose %s a lost publish already wrote",
    (_, held, edit, written) => {
      const loaded = createTestRoadmapItem("Item", { ...held, id: null })
      const changes = editItem(NO_CHANGES, undefined, loaded, 1, edit)

      expect(
        matchItemChanges([first, { ...loaded, ...written }], changes).get(1),
      ).toBe(changes.items[0])
    },
  )
})

describe("reconcile", () => {
  it("drops what a fresh read already holds and keeps the rest, bases unchanged", () => {
    const changes = editRoadmap(NO_CHANGES, roadmap, {
      title: "New title",
      vision: "New vision",
    })
    const reread = { ...roadmap, title: { en: "New title", cy: "" } }

    expect(reconcileRoadmap(changes, reread).roadmap).toEqual({
      vision: { base: "A vision", value: "New vision" },
    })
    expect(reconcileRoadmap(changes, roadmap)).toBe(changes)
  })

  it("keeps No family or category pending while a read names one it can't link", () => {
    const linked = {
      ...roadmap,
      family: { en: "Single Record", cy: "Cofnod Sengl" },
      familyId: "fc29g5b9",
      category: { en: "Clinical", cy: "" },
      categoryId: "khzpchkh",
    }
    const changes = editRoadmap(NO_CHANGES, linked, {
      familyId: "",
      categoryId: "",
    })
    const listsMissing = { ...linked, familyId: null, categoryId: null }
    const cleared = {
      ...listsMissing,
      family: null,
      category: null,
    }

    expect(reconcileRoadmap(changes, listsMissing)).toBe(changes)
    expect(reconcileRoadmap(changes, cleared).roadmap).toEqual({})
  })

  it("follows an item to its new place, drops held fields and keeps an item not found", () => {
    let changes = editItem(NO_CHANGES, undefined, first, 0, {
      title: "One",
      phase: "Beta",
    })
    changes = editItem(changes, undefined, second, 1, { title: "Two" })
    const firstNow = { ...first, title: { en: "One", cy: "" } }
    const other = createTestRoadmapItem("Other")

    const reconciled = reconcileItems(changes, [other, firstNow])

    expect(reconciled.items).toEqual([
      {
        item: firstNow,
        position: 1,
        fields: { phase: { base: "", value: "Beta" } },
      },
      changes.items[1],
    ])
  })

  it("keeps the content first loaded, so a copy that became the first row is refused", () => {
    const loaded = createTestRoadmapItem("Shared", { id: "sharedid" })
    const changes = editItem(NO_CHANGES, undefined, loaded, 0, {
      title: "Mine",
    })
    const copy = {
      ...loaded,
      description: { en: "A co-lead's copy", cy: "" },
    }

    const reconciled = reconcileItems(changes, [copy])
    expect(reconciled).toBe(changes)

    const plan = planRoadmapPublish(reconciled, {
      roadmap,
      items: [copy, { ...loaded, id: null }],
      repeatedIds: new Set(["sharedid"]),
      takenIds: new Set(["sharedid"]),
      missingLists: new Set(),
      organisationIds: new Set(),
    })
    expect(plan).toMatchObject({
      kind: "settled",
      outcome: { status: "refused" },
    })
  })
})

describe("an item without an ID, found by the details it shows (STY-039 S15)", () => {
  /** Details of the levels given, each named for its place. */
  const lines = (...levels: number[]) =>
    levels.map((level, index) => ({
      text: `Detail ${String(index + 1)}`,
      level,
    }))
  const detailed = (...levels: number[]) => ({ en: lines(...levels), cy: [] })
  /** `detailed`, with the text of the line at `at` read as `text`. */
  const rewritten = (levels: number[], at: number, text: string) => ({
    en: lines(...levels).map((line, index) =>
      index === at ? { ...line, text } : line,
    ),
    cy: [],
  })
  const PENDING = "Detail 1\n- Detail 2\n-- Detail 3\n-- Detail 4"
  const welsh = {
    en: lines(0, 1),
    cy: lines(0, 1).map((line) => ({ ...line, text: "Cymraeg" })),
  }

  it.each<
    [
      row: string,
      held: number[],
      edit: ItemValues,
      read: Partial<RoadmapItem>,
      found: boolean,
    ]
  >([
    [
      "is found in a row showing the same list with a hyphen on every line, whatever else is pending",
      [0, 1],
      { title: "Video calls" },
      { details: detailed(1, 2) },
      true,
    ],
    [
      "is found in a row showing the same list with a hyphen on every line, with a pending change of its details",
      [0, 1],
      { details: "Detail 1\n- Detail 2\nDetail 3" },
      { details: detailed(1, 2) },
      true,
    ],
    [
      "is found in a row showing the same list, written with other hyphens, below the third level",
      [0, 1, 2, 3],
      { phase: "Beta" },
      { details: detailed(1, 2, 3, 4) },
      true,
    ],
    [
      "is found in a row holding the pending details, however their hyphens are written",
      [0, 1],
      { details: PENDING },
      { details: detailed(0, 1, 2, 2) },
      true,
    ],
    [
      "is found in a row holding the pending details with a hyphen on every line",
      [0, 1],
      { details: PENDING },
      { details: detailed(1, 2, 3, 3) },
      true,
    ],
    [
      "is not found once its details read as another list",
      [0, 1],
      { title: "Video calls" },
      { details: rewritten([0, 1], 1, "Other") },
      false,
    ],
    [
      "is not found once its details gain Welsh",
      [0, 1],
      { title: "Video calls" },
      { details: welsh, hasWelshDetails: true },
      false,
    ],
    [
      "is not found in a row whose fourth level a co-lead moved to the third, though the field would show both alike",
      [0, 1, 2, 3],
      { phase: "Beta" },
      { details: detailed(0, 1, 2, 2) },
      false,
    ],
    [
      "is not found once a detail's text reads otherwise, a hyphen after its nesting included",
      [0, 1, 2, 3],
      { phase: "Beta" },
      { details: rewritten([0, 1, 2, 3], 3, "-Detail 4") },
      false,
    ],
    [
      "is not found in a row that shows a fourth level, though the field would show it as the pending list",
      [0, 1],
      { details: PENDING },
      { details: detailed(0, 1, 2, 3) },
      false,
    ],
  ])("%s", (_, held, edit, read, found) => {
    const loaded = createTestRoadmapItem("Legacy", {
      details: detailed(...held),
    })
    const changes = editItem(NO_CHANGES, undefined, loaded, 1, edit)

    const matched = matchItemChanges([first, { ...loaded, ...read }], changes)

    expect(matched.size).toBe(found ? 1 : 0)
    expect(matched.get(1)).toBe(found ? changes.items[0] : undefined)
  })
})

describe("an item without an ID holding Welsh details, found by the Welsh it shows too (STY-151 S1)", () => {
  const ENGLISH = [
    { text: "Plan", level: 0 },
    { text: "Build", level: 0 },
  ]
  const loaded = createTestRoadmapItem("Legacy", {
    details: {
      en: ENGLISH,
      cy: [
        { text: "Cynllunio", level: 0 },
        { text: "Arolygu", level: 1 },
      ],
    },
    hasWelshDetails: true,
  })
  const partly = createTestRoadmapItem("Legacy", {
    details: { en: ENGLISH, cy: [] },
    hasWelshDetails: true,
    writtenWelshDetails: "Cynllunio\n-",
  })

  it.each<
    [row: string, item: RoadmapItem, read: Partial<RoadmapItem>, found: boolean]
  >([
    [
      "is found in a row showing the same Welsh list with a hyphen on every line",
      loaded,
      {
        details: {
          en: ENGLISH,
          cy: [
            { text: "Cynllunio", level: 1 },
            { text: "Arolygu", level: 2 },
          ],
        },
      },
      true,
    ],
    [
      "is not found once a co-lead moves a Welsh line, its English as it was",
      loaded,
      {
        details: {
          en: ENGLISH,
          cy: [
            { text: "Cynllunio", level: 0 },
            { text: "Arolygu", level: 0 },
          ],
        },
      },
      false,
    ],
    [
      "is not found once a co-lead changes partly translated Welsh, shown as the English",
      partly,
      { writtenWelshDetails: "Cynllun\n-" },
      false,
    ],
  ])("%s", (_, item, read, found) => {
    const changes = editItem(NO_CHANGES, undefined, item, 1, { phase: "Beta" })

    const matched = matchItemChanges([first, { ...item, ...read }], changes)

    expect(matched.size).toBe(found ? 1 : 0)
  })
})

describe("pruneOrphanItemEdits (STY-226, STY-186 D8)", () => {
  it("drops active edits to deleted API items while keeping surviving items, Sheets-style null-ID items and dormant edits beneath removals", () => {
    const sheetsItem = createTestRoadmapItem("Sheets row", {
      id: null,
      placement: "now",
    })
    const removedItem = createTestRoadmapItem("Deleted under removal", {
      id: "removed-id",
      placement: "later",
    })
    let changes = editItem(NO_CHANGES, undefined, first, 0, {
      title: "Orphan edit",
    })
    changes = editItem(changes, undefined, second, 1, {
      title: "Surviving edit",
    })
    changes = editItem(changes, undefined, sheetsItem, 2, {
      title: "Sheets edit",
    })
    changes = editItem(changes, undefined, removedItem, 3, {
      title: "Dormant edit",
    })
    changes = removeItem(changes, removedItem, 3)

    const result = pruneOrphanItemEdits(changes, [second])

    expect(result.droppedCount).toBe(1)
    expect(result.changes.items.map(({ item }) => item.id)).toEqual([
      second.id,
      null,
      removedItem.id,
    ])
    expect(result.changes.removals).toEqual(changes.removals)
  })
})
