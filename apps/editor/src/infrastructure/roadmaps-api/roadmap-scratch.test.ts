import { describe, expect, it } from "vitest"

import {
  type ItemChanges,
  type ItemRemoval,
  NO_CHANGES,
  type NewItem,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import { privateScratchWrite, scratchWrite } from "./roadmap-scratch"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import { toRoadmapItem } from "./to-roadmap-item"

const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const id = (suffix: string) => `0190f1c2-0000-7000-8000-0000000000${suffix}`

const PATIENTS = id("01")
const PAPER_FORMS = id("02")
const CARERS = id("03")
const BOOKING_ID = id("a1")
const PROXY_ID = id("a2")
const WEARABLES_ID = id("a3")
const NEW_ITEM_ID = id("99")
const VERSION_1 = id("b1")

const BOOKING = toRoadmapItem(
  createTestRoadmapItemResponse({
    id: BOOKING_ID,
    placement: "now",
    position: 0,
    title: { en: "Book GP appointments", cy: "Trefnu apwyntiadau" },
    tags: [
      { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
      { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
    ],
  }),
)

const PROXY = toRoadmapItem(
  createTestRoadmapItemResponse({
    id: PROXY_ID,
    placement: "next",
    position: 1,
    title: { en: "Proxy access", cy: null },
    tags: [{ id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } }],
  }),
)

const WEARABLES = toRoadmapItem(
  createTestRoadmapItemResponse({
    id: WEARABLES_ID,
    placement: "later",
    position: 2,
    title: { en: "Wearables", cy: "Dyfeisiau gwisgadwy" },
    tags: [
      { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
    ],
  }),
)

const BOOKING_EDIT: ItemChanges = {
  item: BOOKING,
  position: 0,
  fields: {
    tags: {
      base: "Patients, Paper forms",
      value: "Paper forms, Wheelchair users,  Home   Visits ",
    },
  },
}

const PROXY_EDIT: ItemChanges = {
  item: PROXY,
  position: 1,
  fields: {
    tags: { base: "Carers", value: "home visits" },
  },
}

const WEARABLES_DORMANT_EDIT: ItemChanges = {
  item: WEARABLES,
  position: 2,
  fields: {
    title: { base: "Wearables", value: "Wearable devices" },
    tags: { base: "Paper forms", value: "Paper forms, Dormant only" },
  },
}

const WEARABLES_REMOVAL: ItemRemoval = { item: WEARABLES, position: 2 }

const VIDEO_CALLS: NewItem = {
  id: NEW_ITEM_ID,
  values: {
    title: "Video calls",
    description: "",
    expectedOutcome: "",
    phase: "",
    placement: "next",
    tags: "wheelchair users, New item tag",
    organisationIds: "",
    details: "",
  },
}

describe("privateScratchWrite (STY-225 S1, STY-186 D2, D9–D10)", () => {
  it("preserves dormant edits beneath removals while Save's scratchWrite keeps suppressing them", () => {
    const changes: RoadmapChanges = {
      ...NO_CHANGES,
      items: [BOOKING_EDIT, PROXY_EDIT, WEARABLES_DORMANT_EDIT],
      newItems: [VIDEO_CALLS],
      removals: [WEARABLES_REMOVAL],
    }

    const privateWrite = privateScratchWrite({
      changes,
      baseRevision: 7,
      expectedVersion: null,
    })

    expect(privateWrite.request.items?.map(({ itemId }) => itemId)).toEqual([
      BOOKING_ID,
      PROXY_ID,
      WEARABLES_ID,
    ])
    expect(privateWrite.request.removals).toHaveLength(1)
    expect(privateWrite.request.expectedVersion).toBeNull()
    expect(privateWrite.request.baseRevision).toBe(7)
    expect(privateWrite.pendingTags.map(({ name }) => name.en)).toEqual([
      "Wheelchair users",
      "Home Visits",
      "Dormant only",
      "New item tag",
    ])
    for (const tag of privateWrite.pendingTags) {
      expect(tag.id).toMatch(UUID7)
    }

    const saveWrite = scratchWrite(
      changes,
      7,
      new Map([
        ["Wheelchair users", id("d1")],
        ["Home   Visits", id("d2")],
        ["home visits", id("d2")],
        ["wheelchair users", id("d1")],
        ["New item tag", id("d3")],
      ]),
    )
    expect(saveWrite.request.items?.map(({ itemId }) => itemId)).toEqual([
      BOOKING_ID,
      PROXY_ID,
    ])
  })

  it("reuses stable pending-tag UUIDv7s by normalised English name and deduplicates repeated tagIds", () => {
    const seeded: ScratchTag = {
      id: id("e2"),
      name: { en: "Home Visits", cy: "" },
    }
    const changes: RoadmapChanges = {
      ...NO_CHANGES,
      items: [
        {
          item: PROXY,
          position: 0,
          fields: {
            tags: { base: "Carers", value: "  home   visits , HOME VISITS " },
          },
        },
      ],
    }

    const written = privateScratchWrite({
      changes,
      baseRevision: 5,
      expectedVersion: VERSION_1,
      pendingTags: [seeded],
    })

    expect(written.request.newTags).toEqual([
      { id: seeded.id, name: { en: "Home Visits", cy: null } },
    ])
    expect(written.request.items?.[0]?.fields.tagIds).toEqual({
      base: [CARERS],
      value: [seeded.id],
    })
    expect(written.pendingTags).toEqual([seeded])
  })

  it("prunes unused pending and resolved tags when untagged from every item", () => {
    const keptPending: ScratchTag = {
      id: id("e3"),
      name: { en: "Wheelchair users", cy: "" },
    }
    const untaggedPending: ScratchTag = {
      id: id("e4"),
      name: { en: "Home visits", cy: "" },
    }
    const keptResolved: ScratchTag = {
      id: PATIENTS,
      name: { en: "Patients", cy: "Cleifion" },
    }
    const untaggedResolved: ScratchTag = {
      id: PAPER_FORMS,
      name: { en: "Paper forms", cy: "Ffurflenni papur" },
    }
    const changes: RoadmapChanges = {
      ...NO_CHANGES,
      items: [
        {
          item: PROXY,
          position: 0,
          fields: {
            tags: {
              base: "Carers",
              value: "Carers, Patients, Wheelchair users",
            },
          },
        },
      ],
    }

    const written = privateScratchWrite({
      changes,
      baseRevision: 5,
      expectedVersion: VERSION_1,
      pendingTags: [keptPending, untaggedPending],
      resolvedTags: [keptResolved, untaggedResolved],
    })

    expect(written.request.newTags).toEqual([
      { id: keptPending.id, name: { en: "Wheelchair users", cy: null } },
    ])
    expect(written.request.items?.[0]?.fields.tagIds).toEqual({
      base: [CARERS],
      value: [CARERS, PATIENTS, keptPending.id],
    })
    expect(written.pendingTags).toEqual([keptPending])
    expect(written.resolvedTags).toEqual([keptResolved])
  })

  it("prefers a seeded resolved tenant tag over a same-named pending tag", () => {
    const resolved: ScratchTag = {
      id: CARERS,
      name: { en: "Carers", cy: "Gofalwyr" },
    }
    const collidingPending: ScratchTag = {
      id: id("e5"),
      name: { en: "carers", cy: "" },
    }
    const written = privateScratchWrite({
      changes: {
        ...NO_CHANGES,
        items: [
          {
            item: BOOKING,
            position: 0,
            fields: {
              tags: { base: "Patients, Paper forms", value: "CARERS" },
            },
          },
        ],
      },
      baseRevision: 5,
      expectedVersion: VERSION_1,
      pendingTags: [collidingPending],
      resolvedTags: [resolved],
    })

    expect(written.request.items?.[0]?.fields.tagIds).toEqual({
      base: [PATIENTS, PAPER_FORMS],
      value: [CARERS],
    })
    expect(written.request.newTags).toEqual([])
    expect(written.pendingTags).toEqual([])
    expect(written.resolvedTags).toEqual([resolved])
  })

  it("refuses unsendable local state before any request is sent", () => {
    expect(() =>
      privateScratchWrite({
        changes: NO_CHANGES,
        baseRevision: 0,
        expectedVersion: null,
      }),
    ).toThrow(AppError)

    const untaggedLoaded = {
      ...BOOKING,
      tags: [{ id: null, en: "Patients", cy: "" }],
    }
    expect(() =>
      privateScratchWrite({
        changes: {
          ...NO_CHANGES,
          items: [
            {
              item: untaggedLoaded,
              position: 0,
              fields: { tags: { base: "Patients", value: "Carers" } },
            },
          ],
        },
        baseRevision: 7,
        expectedVersion: null,
      }),
    ).toThrow(AppError)

    expect(() =>
      privateScratchWrite({
        changes: NO_CHANGES,
        baseRevision: 7,
        expectedVersion: null,
        pendingTags: [
          { id: id("e6"), name: { en: "One", cy: "" } },
          { id: id("e6"), name: { en: "Two", cy: "" } },
        ],
      }),
    ).toThrow(AppError)
  })
})
