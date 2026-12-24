import { describe, expect, it } from "vitest"

import { RETIRED_CATEGORY } from "@/domain/roadmap/testing/test-lists"
import { createItemId } from "@/domain/roadmap/item-id"
import { removeItem } from "@/domain/roadmap/item-removal"
import { addNewItem } from "@/domain/roadmap/new-item"
import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { addingItems, NEW_CLINIC } from "@/domain/roadmap/testing/test-new-item"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { unsyncedChanges } from "@/domain/roadmap/unsynced-changes"

import {
  applyItemChanges,
  applyRoadmapChanges,
  type ChangedPart,
  changedParts,
  countChanges,
  editItem,
  editRoadmap,
  publishesNoItems,
  reconcileItems,
  settlePublished,
  shownNewItem,
} from "./pending-changes"
import { first, roadmap, second } from "./testing/pending-changes-fixtures"

describe("changedParts", () => {
  it("lists the roadmap's own fields, then each item in its order as it will read", () => {
    let changes = editRoadmap(NO_CHANGES, roadmap, { vision: "New" })
    changes = editItem(changes, undefined, second, 1, { phase: "Beta" })
    changes = editItem(changes, undefined, first, 0, { title: "One" })

    expect(changedParts(changes)).toEqual<ChangedPart[]>([
      { kind: "roadmap", fields: ["vision"] },
      {
        kind: "item",
        position: 0,
        item: { ...first, title: { en: "One", cy: "" } },
        fields: ["title"],
      },
      {
        kind: "item",
        position: 1,
        item: { ...second, phase: { en: "Beta", cy: "" } },
        fields: ["phase"],
      },
    ])
    expect(changedParts(NO_CHANGES)).toEqual([])
  })
})

describe("apply", () => {
  it("shows the pending English and keeps the Welsh; a cleared field reads as none", () => {
    const changes = editRoadmap(NO_CHANGES, roadmap, {
      title: "New title",
      vision: "",
      productLead: "Sam Evans",
    })

    expect(applyRoadmapChanges(roadmap, changes)).toMatchObject({
      title: { en: "New title", cy: "" },
      vision: null,
      productLead: "Sam Evans",
    })

    const item = createTestRoadmapItem("Item", {
      description: { en: "Old", cy: "Hen" },
    })
    const edited = editItem(NO_CHANGES, undefined, item, 0, {
      description: "New",
    })
    expect(applyItemChanges(item, edited.items[0]).description).toEqual({
      en: "New",
      cy: "Hen",
    })
  })

  describe("a chosen family or category (STY-028 S1)", () => {
    const singleRecord = createTestRoadmap("producta", "Product A", {
      family: { en: "Single Record", cy: "Cofnod Sengl" },
      familyId: "fc29g5b9",
      colour: "#12a3c9",
      category: { en: "GP & Community Services", cy: "Meddygon Teulu" },
      categoryId: "khzpchkh",
    })
    const lists = {
      families: [
        {
          id: "vdkxj63m",
          name: { en: "Medicines & Diagnostics", cy: "Meddyginiaethau" },
          colour: "#006747",
        },
      ],
      categories: [
        {
          id: "w7vrv5kn",
          name: { en: "Tests", cy: "Profion" },
          retiredAt: null,
        },
      ],
    }

    it("shows a chosen family and category as the lists name them, with the family's colour", () => {
      const changes = editRoadmap(NO_CHANGES, singleRecord, {
        familyId: "vdkxj63m",
        categoryId: "w7vrv5kn",
      })

      expect(applyRoadmapChanges(singleRecord, changes, lists)).toMatchObject({
        family: { en: "Medicines & Diagnostics", cy: "Meddyginiaethau" },
        familyId: "vdkxj63m",
        colour: "#006747",
        category: { en: "Tests", cy: "Profion" },
        categoryId: "w7vrv5kn",
      })
    })

    it("shows a retired category by its name (STY-271 S3)", () => {
      const changes = editRoadmap(NO_CHANGES, singleRecord, {
        categoryId: RETIRED_CATEGORY.id,
      })

      expect(
        applyRoadmapChanges(singleRecord, changes, {
          ...lists,
          categories: [RETIRED_CATEGORY],
        }),
      ).toMatchObject({
        category: RETIRED_CATEGORY.name,
        categoryId: RETIRED_CATEGORY.id,
      })
    })

    it("shows no family or category for none, keeping the colour", () => {
      const changes = editRoadmap(NO_CHANGES, singleRecord, {
        familyId: "",
        categoryId: "",
      })

      expect(applyRoadmapChanges(singleRecord, changes, lists)).toMatchObject({
        family: null,
        familyId: null,
        colour: "#12a3c9",
        category: null,
        categoryId: null,
      })
    })
  })
})

describe("a new item (STY-045)", () => {
  const clinic = { title: "Choose a clinic closer to home", placement: "next" }
  const added = addNewItem(
    editItem(NO_CHANGES, undefined, first, 0, { phase: "Beta" }),
    clinic,
    [first, second],
    createItemId,
  )
  const [newItem] = added.newItems
  if (newItem === undefined) throw new Error("The new item is pending")

  it("is one pending change, beside the fields edited (S1)", () => {
    expect(countChanges(added)).toBe(2)
    expect(countChanges(addNewItem(NO_CHANGES, clinic, [], createItemId))).toBe(
      1,
    )
  })

  it("stays pending over a read that doesn't hold it (S4)", () => {
    expect(reconcileItems(added, [first, second])).toBe(added)
  })

  it("is dropped by a read that holds an item with its ID, whatever a co-lead made of it since, the edits kept (S4)", () => {
    const landed = createTestRoadmapItem("Renamed by a co-lead", {
      id: newItem.id,
      placement: "later",
    })

    const reconciled = reconcileItems(added, [first, second, landed])

    expect(reconciled.newItems).toEqual([])
    expect(reconciled.items).toBe(added.items)
  })

  it("is no longer pending once the publish it was sent in lands, and one added since is (S4)", () => {
    const since = addNewItem(
      added,
      { title: "Text reminders", placement: "later" },
      [first, second],
      createItemId,
    )

    const settled = settlePublished(since, added)

    expect(settled.newItems).toEqual(since.newItems.slice(1))
    expect(settled.items).toEqual([])
  })

  it("shows as the item it will read as once published: its English alone, placed, with its ID (STY-046 S3)", () => {
    expect(shownNewItem(NEW_CLINIC)).toEqual(
      createTestRoadmapItem("Choose a clinic closer to home", {
        id: NEW_CLINIC.id,
        placement: "next",
      }),
    )
    const [letters] = addNewItem(
      NO_CHANGES,
      {
        title: "Letters by email",
        description: "Read your letters online.\nNo post.",
        expectedOutcome: "Fewer lost letters",
        phase: "Discovery",
        placement: "delivered-this-year",
        tags: "Patients, Carers",
        organisationIds: "national,sbuhb",
        details: "Appointment letters\n- Outpatients\n-- Adult clinics first",
      },
      [],
      createItemId,
    ).newItems
    if (letters === undefined) throw new Error("The new item is pending")

    expect(shownNewItem(letters)).toEqual(
      createTestRoadmapItem("Letters by email", {
        id: letters.id,
        placement: "delivered-this-year",
        description: { en: "Read your letters online.\nNo post.", cy: "" },
        expectedOutcome: { en: "Fewer lost letters", cy: "" },
        phase: { en: "Discovery", cy: "" },
        tags: [
          { id: null, en: "Patients", cy: "" },
          { id: null, en: "Carers", cy: "" },
        ],
        organisationIds: ["national", "sbuhb"],
        details: {
          en: [
            { text: "Appointment letters", level: 0 },
            { text: "Outpatients", level: 1 },
            { text: "Adult clinics first", level: 2 },
          ],
          cy: [],
        },
      }),
    )
  })

  it("is an item the public would see, so publishing with one never leaves them nothing (STY-046 S10)", () => {
    const unplaced = createTestRoadmapItem("Unplaced", {
      placement: null,
      writtenHorizon: "Soon",
    })

    expect(publishesNoItems([], addingItems(NEW_CLINIC))).toBe(false)
    expect(publishesNoItems([unplaced], addingItems(NEW_CLINIC))).toBe(false)
    // One a read already holds is that item: it counts as the read has it.
    expect(
      publishesNoItems(
        [{ ...unplaced, id: NEW_CLINIC.id }],
        addingItems(NEW_CLINIC),
      ),
    ).toBe(true)
  })
})

describe("a removed item (STY-070)", () => {
  const edited = editItem(NO_CHANGES, undefined, first, 0, { phase: "Beta" })
  const removed = removeItem(removeItem(edited, first, 0), second, 1)

  it("is one pending change, its item's edits beneath it none (STY-049 D5)", () => {
    expect(countChanges(edited)).toBe(1)
    expect(countChanges(removeItem(edited, first, 0))).toBe(1)
    expect(countChanges(removed)).toBe(2)
  })

  it("is no longer pending once the publish it was sent in lands, with the edits beneath it, and one removed since is (S1)", () => {
    const sent = removeItem(edited, first, 0)
    const since = editItem(removed, undefined, second, 1, { phase: "Live" })

    const settled = settlePublished(since, sent)

    expect(settled.removals).toEqual([{ item: second, position: 1 }])
    expect(settled.items.map(({ item }) => item)).toEqual([second])
  })

  it("is no longer pending over a read that no longer holds its ID, while one without an ID follows its item (S5)", () => {
    const secondRead = { ...second, id: "secondid" }

    const reconciled = reconcileItems(removed, [
      createTestRoadmapItem("Other"),
      secondRead,
    ])

    expect(reconciled.removals).toEqual([{ item: secondRead, position: 1 }])
    // S5: the edits beneath the removal of an item gone go with it.
    expect(reconciled.items).toEqual([])
    expect(reconcileItems(removed, [first, secondRead]).removals).toEqual([
      { item: first, position: 0 },
      { item: secondRead, position: 1 },
    ])
  })

  it("is listed as removed at its item's place, as read, its edits beneath it not listed (STY-049 S3, S5)", () => {
    const changes = editItem(
      removeItem(edited, second, 1),
      undefined,
      second,
      1,
      { title: "Two" },
    )

    expect(changedParts(removeItem(changes, first, 0))).toEqual([
      { kind: "removal", position: 0, item: first },
      { kind: "removal", position: 1, item: second },
    ])
    expect(changedParts(edited)).toEqual([
      {
        kind: "item",
        position: 0,
        item: { ...first, phase: { en: "Beta", cy: "" } },
        fields: ["phase"],
      },
    ])
  })

  it("counts an item without an ID that is no longer where it was read as no removed item's (STY-049 S4)", () => {
    const fax = createTestRoadmapItem("Fax")
    const inserted = createTestRoadmapItem("Inserted")

    expect(publishesNoItems([fax], removeItem(NO_CHANGES, fax, 0))).toBe(true)
    expect(
      publishesNoItems([inserted, fax], removeItem(NO_CHANGES, fax, 1)),
    ).toBe(false)
    expect(publishesNoItems([inserted], removeItem(NO_CHANGES, fax, 0))).toBe(
      false,
    )
  })

  it("leaves the public site no items once every placed item is removed (STY-049 S4)", () => {
    const unplaced = createTestRoadmapItem("Unplaced", {
      placement: null,
      writtenHorizon: "Soon",
    })
    const read = [first, unplaced]

    expect(publishesNoItems(read, removeItem(NO_CHANGES, first, 0))).toBe(true)
    expect(publishesNoItems(read, edited)).toBe(false)
    // An edit beneath a removal places nothing.
    const placed = editItem(NO_CHANGES, undefined, unplaced, 0, {
      placement: "now",
    })
    expect(publishesNoItems([unplaced], placed)).toBe(false)
    expect(publishesNoItems([unplaced], removeItem(placed, unplaced, 0))).toBe(
      true,
    )
  })
})

describe("countChanges and unsyncedChanges parity (STY-226)", () => {
  const edited = editItem(NO_CHANGES, undefined, first, 0, {
    title: "Renamed",
    phase: "Beta",
  })
  const removedWithDormant = removeItem(edited, first, 0)
  const combined: RoadmapChanges = {
    ...removedWithDormant,
    roadmap: editRoadmap(NO_CHANGES, roadmap, {
      title: "Renamed roadmap",
      vision: "Updated",
    }).roadmap,
    items: [
      ...removedWithDormant.items,
      ...editItem(NO_CHANGES, undefined, second, 1, { phase: "Live" }).items,
    ],
    newItems: [NEW_CLINIC],
    orders: [
      {
        placement: "now",
        base: [{ id: "firstidx" }],
        items: [{ id: null, item: second, position: 1 }],
      },
    ],
  }

  it.each<[string, RoadmapChanges]>([
    ["empty changes", NO_CHANGES],
    [
      "roadmap field edits",
      editRoadmap(NO_CHANGES, roadmap, { title: "Renamed", vision: "Updated" }),
    ],
    ["active item field edits", edited],
    ["removal with dormant edits beneath it", removedWithDormant],
    ["new item", addingItems(NEW_CLINIC)],
    [
      "combined roadmap, active, dormant, new item, order and removal",
      combined,
    ],
  ])("agrees on %s", (_label, changes) => {
    expect(unsyncedChanges(changes, NO_CHANGES).count).toBe(
      countChanges(changes),
    )
  })
})
