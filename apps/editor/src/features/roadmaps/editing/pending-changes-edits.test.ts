import { describe, expect, it } from "vitest"

import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import {
  applyItemChanges,
  applyRoadmapChanges,
  countChanges,
  editItem,
  editRoadmap,
  matchItemChanges,
  publishesNoItems,
  reconcileItems,
  settlePublished,
  undoItem,
} from "./pending-changes"
import { first, roadmap, second } from "./testing/pending-changes-fixtures"

describe("editRoadmap", () => {
  it("keeps trimmed values with the loaded text as their base", () => {
    const changes = editRoadmap(NO_CHANGES, roadmap, {
      title: "  New title ",
      vision: "",
      productLead: "",
    })

    expect(changes.roadmap).toEqual({
      title: { base: "Product A", value: "New title" },
      vision: { base: "A vision", value: "" },
    })
  })

  it("keeps the first base over later edits, and drops an edit back to it", () => {
    const once = editRoadmap(NO_CHANGES, roadmap, { title: "Second title" })
    const reread = createTestRoadmap("producta", "Co-lead's title")

    const twice = editRoadmap(once, reread, { title: "Third title" })
    expect(twice.roadmap.title).toEqual({
      base: "Product A",
      value: "Third title",
    })
    expect(editRoadmap(twice, reread, { title: "Product A" }).roadmap).toEqual(
      {},
    )
    expect(
      editRoadmap(twice, reread, { title: "Co-lead's title" }).roadmap,
    ).toEqual({})
  })

  it("edits from the Product Lead's own publish, landed while the form was open", () => {
    const pending = editRoadmap(NO_CHANGES, roadmap, { vision: "Published" })
    const shown = applyRoadmapChanges(roadmap, pending)
    const settled = settlePublished(pending, pending)
    const published = createTestRoadmap("producta", "Product A", {
      vision: { en: "Published", cy: "Gweledigaeth" },
    })

    const changes = editRoadmap(
      settled,
      roadmap,
      { vision: "Again" },
      { shown, latest: published },
    )

    expect(changes.roadmap).toEqual({
      vision: { base: "Published", value: "Again" },
    })
  })

  it("still edits from what the form opened on when a co-lead changed it since", () => {
    const coLead = createTestRoadmap("producta", "Product A", {
      vision: { en: "Co-lead's vision", cy: "Gweledigaeth" },
    })

    const changes = editRoadmap(
      NO_CHANGES,
      roadmap,
      { vision: "Mine" },
      { shown: roadmap, latest: coLead },
    )

    expect(changes.roadmap).toEqual({
      vision: { base: "A vision", value: "Mine" },
    })
  })
})

describe("editItem", () => {
  it("adds an entry, replaces it on the next edit and removes it when nothing differs", () => {
    const added = editItem(NO_CHANGES, undefined, second, 1, {
      title: "Second",
      phase: " Beta ",
    })
    expect(added.items).toEqual([
      {
        item: second,
        position: 1,
        fields: { phase: { base: "", value: "Beta" } },
      },
    ])

    const [entry] = added.items
    const replaced = editItem(added, entry, second, 1, { phase: "Live" })
    expect(replaced.items).toEqual([
      {
        item: second,
        position: 1,
        fields: { phase: { base: "", value: "Live" } },
      },
    ])

    expect(
      editItem(replaced, replaced.items[0], second, 1, { phase: "" }).items,
    ).toEqual([])
  })

  it("takes each base from the item the form opened on, keeping the item first loaded", () => {
    const opened = { ...first, phase: { en: "Alpha", cy: "" } }
    const once = editItem(NO_CHANGES, undefined, opened, 0, { title: "One" })
    const reread = { ...opened, phase: { en: "Co-lead's phase", cy: "" } }

    const twice = editItem(once, once.items[0], reread, 0, { phase: "Beta" })

    expect(twice.items).toEqual([
      {
        item: opened,
        position: 0,
        fields: {
          title: { base: "First", value: "One" },
          phase: { base: "Co-lead's phase", value: "Beta" },
        },
      },
    ])
  })

  it("undoes one item without touching another", () => {
    const one = editItem(NO_CHANGES, undefined, first, 0, { title: "One" })
    const both = editItem(one, undefined, second, 1, { title: "Two" })
    const [firstEntry] = both.items
    if (!firstEntry) throw new Error("expected an entry")

    expect(undoItem(both, firstEntry).items).toEqual([both.items[1]])
  })

  it("edits an item from the Product Lead's own publish, landed while its form was open", () => {
    const pending = editItem(NO_CHANGES, undefined, first, 0, {
      description: "Published",
    })
    const [entry] = pending.items
    const shown = applyItemChanges(first, entry)
    const settled = settlePublished(pending, pending)
    const published = { ...first, description: { en: "Published", cy: "" } }

    const changes = editItem(
      settled,
      undefined,
      first,
      0,
      { description: "Again" },
      { shown, latest: published },
    )

    expect(changes.items[0]?.fields).toEqual({
      description: { base: "Published", value: "Again" },
    })
  })
})

describe("a move (STY-031)", () => {
  const unplaced = createTestRoadmapItem("Unplaced", {
    id: "unplaced",
    placement: null,
    writtenHorizon: "Soon",
  })

  it("shows the item in its new placement, an unplaced one no longer flagged (S1, S4)", () => {
    const moved = editItem(NO_CHANGES, undefined, unplaced, 0, {
      placement: "later",
    })

    expect(moved.items[0]?.fields).toEqual({
      placement: { base: "", value: "later" },
    })
    expect(applyItemChanges(unplaced, moved.items[0])).toEqual({
      ...unplaced,
      placement: "later",
      writtenHorizon: null,
    })
    expect(countChanges(moved)).toBe(1)
  })

  it("leaves the public nothing to see until an item is in a horizon or section, counting a pending move (STY-042 S3)", () => {
    const moved = editItem(NO_CHANGES, undefined, unplaced, 0, {
      placement: "later",
    })
    const retitled = editItem(NO_CHANGES, undefined, unplaced, 0, {
      title: "Still unplaced",
    })

    expect(publishesNoItems([], undefined)).toBe(true)
    expect(publishesNoItems([unplaced], undefined)).toBe(true)
    expect(publishesNoItems([unplaced], retitled)).toBe(true)
    expect(publishesNoItems([unplaced], moved)).toBe(false)
    expect(publishesNoItems([unplaced, first], undefined)).toBe(false)
  })

  it("is no change once moved back (S5)", () => {
    const moved = editItem(NO_CHANGES, undefined, first, 0, {
      placement: "later",
    })

    expect(
      editItem(moved, moved.items[0], first, 0, { placement: "now" }),
    ).toEqual(NO_CHANGES)
  })

  it("is dropped by a read that finds the item already there, which it then holds (S9)", () => {
    const moved = editItem(NO_CHANGES, undefined, unplaced, 0, {
      placement: "now",
      title: "Placed",
    })
    const placed = {
      ...unplaced,
      placement: "now",
      writtenHorizon: null,
    } as const

    expect(reconcileItems(moved, [placed]).items).toEqual([
      {
        item: placed,
        position: 0,
        fields: { title: { base: "Unplaced", value: "Placed" } },
      },
    ])
  })

  it("finds an item without an ID that a lost publish already moved", () => {
    const moved = editItem(NO_CHANGES, undefined, second, 1, {
      placement: "later",
    })
    const read = [first, { ...second, placement: "later" } as const]

    expect(matchItemChanges(read, moved).get(1)).toBe(moved.items[0])
  })
})

describe("the order of moves (STY-051 D3)", () => {
  const third = createTestRoadmapItem("Third", { id: "thirdidx" })
  const titles = (changes: RoadmapChanges) =>
    changes.items.map(({ item }) => item.title.en)
  const entryOf = (changes: RoadmapChanges, item: typeof first) =>
    changes.items.find((entry) => entry.item === item)

  /** First moved to Later, then Third. */
  function bothMoved(): RoadmapChanges {
    const one = editItem(NO_CHANGES, undefined, first, 0, {
      placement: "later",
    })
    return editItem(one, undefined, third, 2, { placement: "later" })
  }

  it("keeps the items in the order they were moved, whatever else is edited since", () => {
    const moved = bothMoved()
    expect(titles(moved)).toEqual(["First", "Third"])

    const retitled = editItem(moved, entryOf(moved, first), first, 0, {
      title: "Renamed",
    })

    expect(titles(retitled)).toEqual(["First", "Third"])
    expect(retitled.items[0]?.fields).toEqual({
      placement: { base: "now", value: "later" },
      title: { base: "First", value: "Renamed" },
    })
  })

  it("keeps an item's turn when it is given the placement it is already moved to", () => {
    const moved = bothMoved()

    expect(
      titles(
        editItem(moved, entryOf(moved, first), first, 0, {
          placement: "later",
          phase: "Beta",
        }),
      ),
    ).toEqual(["First", "Third"])
  })

  it("puts an item moved again after those moved before it", () => {
    const moved = bothMoved()

    expect(
      titles(
        editItem(moved, entryOf(moved, first), first, 0, { placement: "next" }),
      ),
    ).toEqual(["Third", "First"])
  })

  it("keeps the order through a read and a publish that drop some of the items' changes", () => {
    const fourth = createTestRoadmapItem("Fourth", { id: "fourthid" })
    const moved = [third, fourth, first].reduce(
      (changes, item, at) =>
        editItem(changes, undefined, item, at, {
          placement: "later",
          title: `${item.title.en}, renamed`,
        }),
      NO_CHANGES,
    )
    // By ID: an entry's item takes each title a read or a publish settles.
    const ids = (changes: RoadmapChanges) =>
      changes.items.map(({ item }) => item.id)
    expect(ids(moved)).toEqual(["thirdidx", "fourthid", "firstidx"])

    // A read holds Fourth's whole change and Third's title; the others' moves stay.
    const read = [
      { ...third, title: { en: "Third, renamed", cy: "" } },
      {
        ...fourth,
        title: { en: "Fourth, renamed", cy: "" },
        placement: "later" as const,
      },
      first,
    ]
    const reconciled = reconcileItems(moved, read)
    expect(ids(reconciled)).toEqual(["thirdidx", "firstidx"])

    // A publish of the titles alone lands: the moves, made meanwhile, stay in order.
    const sent: RoadmapChanges = {
      ...moved,
      items: moved.items.map((entry) => ({
        ...entry,
        fields: { title: entry.fields.title },
      })) as RoadmapChanges["items"],
    }
    const settled = settlePublished(moved, sent)
    expect(ids(settled)).toEqual(["thirdidx", "fourthid", "firstidx"])
    expect(settled.items.map(({ fields }) => Object.keys(fields))).toEqual([
      ["placement"],
      ["placement"],
      ["placement"],
    ])
  })

  it("puts an item moved after one edited before it was, and one moved back and out again last", () => {
    const edited = editItem(NO_CHANGES, undefined, second, 1, {
      title: "Edited first",
    })
    const moved = editItem(edited, undefined, first, 0, { placement: "later" })
    const secondMoved = editItem(moved, entryOf(moved, second), second, 1, {
      placement: "later",
    })
    expect(titles(secondMoved)).toEqual(["First", "Second"])

    const back = editItem(secondMoved, entryOf(secondMoved, first), first, 0, {
      placement: "now",
      title: "Kept",
    })
    expect(titles(back)).toEqual(["First", "Second"])
    const again = editItem(back, entryOf(back, first), first, 0, {
      placement: "later",
    })
    expect(titles(again)).toEqual(["Second", "First"])
  })
})
