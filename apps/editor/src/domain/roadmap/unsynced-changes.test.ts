import { describe, expect, it } from "vitest"

import {
  type ItemChanges,
  type ItemRemoval,
  markedUpdated,
  NO_CHANGES,
  type NewItem,
  type PlacementOrder,
  type RoadmapChanges,
} from "./roadmap-changes"
import { createTestRoadmapItem } from "./testing/test-roadmap-item"
import { unsyncedChanges } from "./unsynced-changes"

const PATIENTS = "0190f1c2-0000-7000-8000-000000000001"
const CARERS = "0190f1c2-0000-7000-8000-000000000003"
const OTHER_TAG = "0190f1c2-0000-7000-8000-000000000004"
const ITEM_1_ID = "0190f1c2-0000-7000-8000-0000000000a1"
const ITEM_2_ID = "0190f1c2-0000-7000-8000-0000000000a2"
const ITEM_3_ID = "0190f1c2-0000-7000-8000-0000000000a3"
const NEW_1_ID = "0190f1c2-0000-7000-8000-000000000091"
const NEW_2_ID = "0190f1c2-0000-7000-8000-000000000092"

const item1 = createTestRoadmapItem("Booking", {
  id: ITEM_1_ID,
  placement: "now",
  tags: [
    { id: PATIENTS, en: "Patients", cy: "Cleifion" },
    { id: CARERS, en: "Carers", cy: "Gofalwyr" },
  ],
  organisationIds: ["org-1"],
  details: { en: [{ text: "Step 1", level: 0 }], cy: [] },
})

const item2 = createTestRoadmapItem("Proxy access", {
  id: ITEM_2_ID,
  placement: "now",
})

const item3 = createTestRoadmapItem("Wearables", {
  id: ITEM_3_ID,
  placement: "later",
})

const edit1: ItemChanges = {
  item: item1,
  position: 0,
  fields: {
    title: { base: "Booking", value: "Online booking" },
    tags: { base: "Patients, Carers", value: "Patients, Home Visits" },
  },
}

const dormantEdit: ItemChanges = {
  item: item3,
  position: 2,
  fields: {
    title: { base: "Wearables", value: "Wearable devices" },
    phase: { base: "", value: "Beta" },
  },
}

const removal3: ItemRemoval = { item: item3, position: 2 }

const newItem1: NewItem = {
  id: NEW_1_ID,
  values: {
    title: "Video calls",
    description: "Remote consultations",
    expectedOutcome: "",
    phase: "Alpha",
    placement: "next",
    tags: "Patients, Wheelchair users",
    organisationIds: "org-1,org-2",
    details: "Clinics\n- Outpatients",
  },
}

const newItem2: NewItem = {
  id: NEW_2_ID,
  values: {
    title: "SMS reminders",
    description: "",
    expectedOutcome: "",
    phase: "",
    placement: "next",
    tags: "",
    organisationIds: "",
    details: "",
  },
}

const orderNow: PlacementOrder = {
  placement: "now",
  base: [{ id: ITEM_1_ID }, { id: ITEM_2_ID }],
  items: [{ id: ITEM_2_ID }, { id: ITEM_1_ID }],
}

const richChanges: RoadmapChanges = {
  roadmap: {
    title: { base: "NHS Wales App", value: "NHS App" },
  },
  items: [edit1, dormantEdit],
  newItems: [newItem1],
  orders: [orderNow],
  removals: [removal3],
}

describe("unsyncedChanges (STY-226 S2, STY-186 D11)", () => {
  it("reports zero delta when both sides are empty or identical", () => {
    expect(unsyncedChanges(undefined, undefined)).toEqual({
      roadmapFields: [],
      itemFields: [],
      dormantItemFields: [],
      newItems: [],
      orders: [],
      removals: [],
      count: 0,
      hasChanges: false,
    })
    expect(unsyncedChanges(NO_CHANGES, NO_CHANGES)).toMatchObject({
      count: 0,
      hasChanges: false,
    })
    expect(unsyncedChanges(richChanges, richChanges)).toMatchObject({
      count: 0,
      hasChanges: false,
    })
  })

  it("matches user-visible edit count when nothing has been synced yet, excluding dormant edits beneath removals", () => {
    const delta = unsyncedChanges(richChanges, NO_CHANGES)

    // 1 roadmap field + 2 active item fields + 1 new item + 1 order + 1 removal = 6
    // (dormantEdit's 2 fields beneath removal3 are not counted in `count`).
    expect(delta.count).toBe(6)
    expect(delta.hasChanges).toBe(true)
    expect(delta.roadmapFields).toEqual([{ field: "title", kind: "added" }])
    expect(delta.itemFields).toEqual([
      { target: edit1, field: "title", kind: "added" },
      { target: edit1, field: "tags", kind: "added" },
    ])
    expect(delta.dormantItemFields).toEqual([
      { target: dormantEdit, field: "title", kind: "added" },
      { target: dormantEdit, field: "phase", kind: "added" },
    ])
    expect(delta.newItems).toEqual([{ id: NEW_1_ID, kind: "added" }])
    expect(delta.orders).toEqual([{ placement: "now", kind: "added" }])
    expect(delta.removals).toEqual([{ target: removal3, kind: "added" }])
  })

  describe("roadmap fields", () => {
    const synced: RoadmapChanges = {
      ...NO_CHANGES,
      roadmap: {
        title: { base: "NHS Wales App", value: "NHS App" },
        vision: { base: "", value: "Clear vision" },
      },
    }

    it("tracks added, modified, reverted and undone roadmap fields", () => {
      const modified: RoadmapChanges = {
        ...NO_CHANGES,
        roadmap: {
          title: { base: "NHS Wales App", value: "NHS App v2" },
          statusLabel: { base: "", value: "Live" },
        },
      }
      const delta = unsyncedChanges(modified, synced)

      expect(delta.count).toBe(3)
      expect(delta.hasChanges).toBe(true)
      expect(delta.roadmapFields).toEqual([
        { field: "title", kind: "modified" },
        { field: "statusLabel", kind: "added" },
        { field: "vision", kind: "undone" },
      ])

      // Reverting back to synced (even with outer whitespace) leaves no delta.
      const reverted: RoadmapChanges = {
        ...NO_CHANGES,
        roadmap: {
          title: { base: "NHS Wales App", value: "  NHS App  " },
          vision: { base: "", value: "Clear vision" },
        },
      }
      expect(unsyncedChanges(reverted, synced)).toMatchObject({
        count: 0,
        hasChanges: false,
      })
    })

    it("detects base updates (keepMine) and transient lastUpdated overwrite removal (D9)", () => {
      const rebased: RoadmapChanges = {
        ...synced,
        roadmap: {
          ...synced.roadmap,
          title: { base: "Co-lead title", value: "NHS App" },
        },
      }
      expect(unsyncedChanges(rebased, synced)).toMatchObject({
        count: 1,
        hasChanges: true,
        roadmapFields: [{ field: "title", kind: "modified" }],
      })

      // Refused Save carrying markedUpdated(synced, today) leaves lastUpdated overwrite
      // in lastSyncedChanges while the store keeps synced without lastUpdated.
      const savedWithOverwrite = markedUpdated(synced, "2026-12-18")
      expect(unsyncedChanges(synced, savedWithOverwrite)).toMatchObject({
        count: 1,
        hasChanges: true,
        roadmapFields: [{ field: "lastUpdated", kind: "undone" }],
      })

      // Distinguishes same date value with vs without overwrite flag.
      const withoutOverwrite: RoadmapChanges = {
        ...synced,
        roadmap: {
          ...synced.roadmap,
          lastUpdated: { base: "", value: "2026-12-18" },
        },
      }
      expect(
        unsyncedChanges(withoutOverwrite, savedWithOverwrite),
      ).toMatchObject({
        count: 1,
        hasChanges: true,
        roadmapFields: [{ field: "lastUpdated", kind: "modified" }],
      })
    })
  })

  describe("item fields and canonical equivalence", () => {
    it.each<[string, ItemChanges["fields"], ItemChanges["fields"]]>([
      [
        "tags in different order, case and inner whitespace",
        { tags: { base: "Patients, Carers", value: "Patients, Home Visits" } },
        {
          tags: {
            base: "Patients, Carers",
            value: "home   visits, PATIENTS, patients",
          },
        },
      ],
      [
        "organisationIds in different order",
        { organisationIds: { base: "org-1", value: "org-2,org-1" } },
        { organisationIds: { base: "org-1", value: "org-1,org-2" } },
      ],
      [
        "details in equivalent canonical outline form",
        { details: { base: "Step 1", value: "Step 1\n- Sub" } },
        { details: { base: "Step 1", value: "Step 1\n---   Sub  " } },
      ],
      [
        "trimmed text field",
        { title: { base: "Booking", value: "Online booking" } },
        { title: { base: "Booking", value: "  Online booking  " } },
      ],
    ])(
      "treats %s as synced with zero delta",
      (_label, syncedFields, currentFields) => {
        const synced: RoadmapChanges = {
          ...NO_CHANGES,
          items: [{ item: item1, position: 0, fields: syncedFields }],
        }
        const current: RoadmapChanges = {
          ...NO_CHANGES,
          items: [{ item: item1, position: 0, fields: currentFields }],
        }

        expect(unsyncedChanges(current, synced)).toMatchObject({
          count: 0,
          hasChanges: false,
        })
      },
    )

    it("detects added, modified, undone and re-based item fields (including base tag ID updates)", () => {
      const synced: RoadmapChanges = { ...NO_CHANGES, items: [edit1] }
      const current: RoadmapChanges = {
        ...NO_CHANGES,
        items: [
          {
            item: {
              ...item1,
              // keepMine on a tags conflict updates base tag IDs even if value matches.
              tags: [{ id: OTHER_TAG, en: "Patients", cy: "" }],
            },
            position: 0,
            fields: {
              tags: { base: "Patients", value: "Patients, Home Visits" },
              phase: { base: "", value: "Live" },
            },
          },
        ],
      }

      const delta = unsyncedChanges(current, synced)
      expect(delta.count).toBe(3)
      expect(delta.hasChanges).toBe(true)
      expect(delta.itemFields).toEqual([
        { target: edit1, field: "title", kind: "undone" },
        { target: current.items[0], field: "phase", kind: "added" },
        { target: current.items[0], field: "tags", kind: "modified" },
      ])
    })

    it("detects move-order changes to the same destination placement as payload changes", () => {
      const move1: ItemChanges = {
        item: item1,
        position: 0,
        fields: { placement: { base: "now", value: "next" } },
      }
      const move2: ItemChanges = {
        item: item2,
        position: 1,
        fields: { placement: { base: "now", value: "next" } },
      }
      const synced: RoadmapChanges = { ...NO_CHANGES, items: [move1, move2] }
      const reordered: RoadmapChanges = { ...NO_CHANGES, items: [move2, move1] }

      const delta = unsyncedChanges(reordered, synced)
      expect(delta.hasChanges).toBe(true)
      expect(delta.count).toBe(0)
    })
  })

  describe("removals and dormant edits beneath removals", () => {
    it("counts removing a synced edited item as 1 without misreporting the dormant edit as undone", () => {
      const synced: RoadmapChanges = { ...NO_CHANGES, items: [dormantEdit] }
      const current: RoadmapChanges = {
        ...NO_CHANGES,
        items: [dormantEdit],
        removals: [removal3],
      }

      const delta = unsyncedChanges(current, synced)
      expect(delta.count).toBe(1)
      expect(delta.hasChanges).toBe(true)
      expect(delta.removals).toEqual([{ target: removal3, kind: "added" }])
      expect(delta.itemFields).toEqual([])
      expect(delta.dormantItemFields).toEqual([])
    })

    it("counts undoing a removal of a synced dormant-edited item as 1, or 2 if also modified", () => {
      const synced: RoadmapChanges = {
        ...NO_CHANGES,
        items: [dormantEdit],
        removals: [removal3],
      }

      const undoneRemovalOnly: RoadmapChanges = {
        ...NO_CHANGES,
        items: [dormantEdit],
      }
      expect(unsyncedChanges(undoneRemovalOnly, synced)).toMatchObject({
        count: 1,
        hasChanges: true,
        removals: [{ target: removal3, kind: "undone" }],
        itemFields: [],
      })

      const undoneAndEdited: RoadmapChanges = {
        ...NO_CHANGES,
        items: [
          {
            ...dormantEdit,
            fields: {
              ...dormantEdit.fields,
              title: { base: "Wearables", value: "Smart wearables" },
            },
          },
        ],
      }
      expect(unsyncedChanges(undoneAndEdited, synced)).toMatchObject({
        count: 2,
        hasChanges: true,
        removals: [{ target: removal3, kind: "undone" }],
        itemFields: [
          {
            target: undoneAndEdited.items[0],
            field: "title",
            kind: "modified",
          },
        ],
      })
    })

    it("marks a changed dormant edit beneath a kept removal as a payload diff without inflating visible count", () => {
      const synced: RoadmapChanges = {
        ...NO_CHANGES,
        items: [dormantEdit],
        removals: [removal3],
      }
      const dormantReconciled: RoadmapChanges = {
        ...NO_CHANGES,
        items: [
          {
            ...dormantEdit,
            fields: {
              title: { base: "Wearables", value: "Wearable devices" },
            },
          },
        ],
        removals: [removal3],
      }

      const delta = unsyncedChanges(dormantReconciled, synced)
      expect(delta.hasChanges).toBe(true)
      expect(delta.count).toBe(0)
      expect(delta.dormantItemFields).toEqual([
        { target: dormantEdit, field: "phase", kind: "undone" },
      ])
    })

    it("detects a removal baseline update (removeAnyway)", () => {
      const synced: RoadmapChanges = { ...NO_CHANGES, removals: [removal3] }
      const updatedBaseline: ItemRemoval = {
        item: { ...item3, title: { en: "Co-lead wearables", cy: "" } },
        position: 2,
      }
      const current: RoadmapChanges = {
        ...NO_CHANGES,
        removals: [updatedBaseline],
      }

      expect(unsyncedChanges(current, synced)).toMatchObject({
        count: 1,
        hasChanges: true,
        removals: [{ target: updatedBaseline, kind: "modified" }],
      })
    })
  })

  describe("new items and placement orders", () => {
    it("counts each added, modified (once across fields) or undone new item as 1 and normalises new-item tags", () => {
      const synced: RoadmapChanges = { ...NO_CHANGES, newItems: [newItem1] }

      // Equivalent tag case/order/spacing on a new item is not an unsynced change.
      const equivalent: RoadmapChanges = {
        ...NO_CHANGES,
        newItems: [
          {
            ...newItem1,
            values: {
              ...newItem1.values,
              tags: "wheelchair   users, PATIENTS",
              organisationIds: "org-2,org-1",
            },
          },
        ],
      }
      expect(unsyncedChanges(equivalent, synced)).toMatchObject({
        count: 0,
        hasChanges: false,
      })

      // Editing multiple fields on newItem1 + adding newItem2 counts as 2.
      const editedAndAdded: RoadmapChanges = {
        ...NO_CHANGES,
        newItems: [
          {
            ...newItem1,
            values: {
              ...newItem1.values,
              title: "HD video calls",
              phase: "Beta",
            },
          },
          newItem2,
        ],
      }
      expect(unsyncedChanges(editedAndAdded, synced)).toMatchObject({
        count: 2,
        hasChanges: true,
        newItems: [
          { id: NEW_1_ID, kind: "modified" },
          { id: NEW_2_ID, kind: "added" },
        ],
      })

      // Undoing newItem1 counts as 1.
      expect(unsyncedChanges(NO_CHANGES, synced)).toMatchObject({
        count: 1,
        hasChanges: true,
        newItems: [{ id: NEW_1_ID, kind: "undone" }],
      })

      // Reordering two new items changes the payload.
      const bothSynced: RoadmapChanges = {
        ...NO_CHANGES,
        newItems: [newItem1, newItem2],
      }
      const swapped: RoadmapChanges = {
        ...NO_CHANGES,
        newItems: [newItem2, newItem1],
      }
      expect(unsyncedChanges(swapped, bothSynced)).toMatchObject({
        count: 0,
        hasChanges: true,
      })
    })

    it("detects added, modified (items or base) and undone placement orders", () => {
      const synced: RoadmapChanges = { ...NO_CHANGES, orders: [orderNow] }

      // Reordered items.
      const reordered: RoadmapChanges = {
        ...NO_CHANGES,
        orders: [
          {
            ...orderNow,
            items: [{ id: ITEM_1_ID }, { id: ITEM_2_ID }],
          },
        ],
      }
      expect(unsyncedChanges(reordered, synced)).toMatchObject({
        count: 1,
        hasChanges: true,
        orders: [{ placement: "now", kind: "modified" }],
      })

      // Base updated via keepMine.
      const rebased: RoadmapChanges = {
        ...NO_CHANGES,
        orders: [
          {
            ...orderNow,
            base: [{ id: ITEM_2_ID }, { id: ITEM_1_ID }],
          },
        ],
      }
      expect(unsyncedChanges(rebased, synced)).toMatchObject({
        count: 1,
        hasChanges: true,
        orders: [{ placement: "now", kind: "modified" }],
      })

      // Undone order.
      expect(unsyncedChanges(NO_CHANGES, synced)).toMatchObject({
        count: 1,
        hasChanges: true,
        orders: [{ placement: "now", kind: "undone" }],
      })
    })
  })
})
