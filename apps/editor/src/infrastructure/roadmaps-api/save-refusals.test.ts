import type { ErrorCode, RoadmapItemResponse } from "@roadmaps/api-types"
import { describe, expect, it } from "vitest"

import {
  type ItemChanges,
  type ItemRemoval,
  markedUpdated,
  type NewItem,
  type PlacementOrder,
  type PublishOutcome,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"

import { ApiError } from "./api-error"
import { saveRefusalWrite } from "./roadmap-scratch"
import { refusedSave } from "./save-refusals"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import { createTestRoadmapResponse } from "./testing/roadmap-response"
import { toRoadmapItem } from "./to-roadmap-item"

const response = createTestRoadmapResponse()
const FAMILY_ID = response.family?.id ?? ""
const NEW_FAMILY = "0190f1c2-0000-7000-8000-0000000000f1"
const OTHER_FAMILY = "0190f1c2-0000-7000-8000-0000000000f2"

const id = (suffix: string) => `0190f1c2-0000-7000-8000-0000000000${suffix}`
const PATIENTS = id("01")
const PAPER_FORMS = id("02")
const CARERS = id("03")
const WHEELCHAIR_USERS = id("04")
const ORG_1 = id("11")
const ORG_2 = id("12")
const ORG_3 = id("13")
const NEW_ITEM = id("99")

const BOOKING_RESPONSE = createTestRoadmapItemResponse({
  id: id("a1"),
  placement: "now",
  title: { en: "Book GP appointments", cy: "Trefnu apwyntiadau" },
  description: { en: "See and book", cy: "Gweld a threfnu" },
  tags: [
    { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
    { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
  ],
  organisationIds: [ORG_1],
  details: { en: "Choose a time\n- Morning", cy: null },
})
const PROXY_RESPONSE = createTestRoadmapItemResponse({
  id: id("a2"),
  placement: "next",
  position: 0,
  title: { en: "Proxy access", cy: null },
  tags: [{ id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } }],
})
const WEARABLES_RESPONSE = createTestRoadmapItemResponse({
  id: id("a3"),
  placement: "later",
  position: 0,
  title: { en: "Wearables", cy: null },
  phase: { en: "Alpha", cy: null },
  details: { en: "Steps\n- Heart rate", cy: "Camau" },
})
const BOOKING = toRoadmapItem(BOOKING_RESPONSE)
const PROXY = toRoadmapItem(PROXY_RESPONSE)
const WEARABLES = toRoadmapItem(WEARABLES_RESPONSE)

const BOOKING_EDIT: ItemChanges = {
  item: BOOKING,
  position: 0,
  fields: {
    title: { base: "Book GP appointments", value: " Book appointments " },
    description: { base: "See and book", value: "" },
    placement: { base: "now", value: "next" },
    tags: {
      base: "Patients, Paper forms",
      value: "Paper forms, Carers, Wheelchair users",
    },
    organisationIds: { base: ORG_1, value: [ORG_2, ORG_1].join(",") },
    details: {
      base: "Choose a time\n- Morning",
      value: "Choose a time\n- Morning\n-- Early",
    },
  },
}
const PROXY_EDIT: ItemChanges = {
  item: PROXY,
  position: 1,
  fields: { phase: { base: "", value: "Beta" } },
}
const WEARABLES_EDIT: ItemChanges = {
  item: WEARABLES,
  position: 2,
  fields: { title: { base: "Wearables", value: "Wearable devices" } },
}
const WEARABLES_REMOVAL: ItemRemoval = { item: WEARABLES, position: 2 }
const VIDEO_CALLS: NewItem = {
  id: NEW_ITEM,
  values: {
    title: "Video calls",
    description: "",
    expectedOutcome: "",
    phase: "",
    placement: "next",
    tags: "Carers",
    organisationIds: "",
    details: "- Clinics",
  },
}
const NEXT_ORDER: PlacementOrder = {
  placement: "next",
  base: [{ id: PROXY_RESPONSE.id }],
  items: [
    { id: NEW_ITEM },
    { id: PROXY_RESPONSE.id },
    { id: BOOKING_RESPONSE.id },
  ],
}

const CHANGES: RoadmapChanges = markedUpdated(
  {
    roadmap: {
      title: { base: "NHS Wales App", value: " NHS App " },
      statusLabel: { base: "Live", value: "" },
      familyId: { base: FAMILY_ID, value: NEW_FAMILY },
    },
    items: [BOOKING_EDIT, PROXY_EDIT, WEARABLES_EDIT],
    newItems: [VIDEO_CALLS],
    orders: [NEXT_ORDER],
    removals: [WEARABLES_REMOVAL],
  },
  "2026-12-07",
)

const RESOLVED_TAGS: readonly ScratchTag[] = [
  { id: CARERS, en: "Carers", cy: "" },
  { id: WHEELCHAIR_USERS, en: "Wheelchair users", cy: "" },
]

const REFUSAL_WRITE = saveRefusalWrite(CHANGES, [], RESOLVED_TAGS)

const CONFLICT = {
  roadmapConflicts: [
    { field: "familyId", current: OTHER_FAMILY },
    { field: "title", current: "Their title" },
  ],
  itemConflicts: [
    { itemId: PROXY_RESPONSE.id, field: "phase", current: null },
    {
      itemId: BOOKING_RESPONSE.id,
      field: "details",
      current: "Choose a time\n- Evening",
    },
    {
      itemId: BOOKING_RESPONSE.id,
      field: "tagIds",
      current: [
        { id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } },
        { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
      ],
    },
    {
      itemId: BOOKING_RESPONSE.id,
      field: "organisationIds",
      current: [ORG_3, ORG_1],
    },
  ],
  orderConflicts: [
    {
      placement: "next",
      current: [
        { itemId: PROXY_RESPONSE.id, title: { en: "Proxy access", cy: null } },
        {
          itemId: BOOKING_RESPONSE.id,
          title: { en: "Book GP appointments", cy: null },
        },
      ],
    },
  ],
  removalConflicts: [
    {
      itemId: WEARABLES_RESPONSE.id,
      current: {
        ...WEARABLES_RESPONSE,
        phase: { en: "Beta", cy: null },
      } satisfies RoadmapItemResponse,
    },
  ],
  missingItemIds: [],
}

function conflictError(
  code: ErrorCode,
  params?: Readonly<Record<string, unknown>>,
): ApiError {
  return new ApiError("unknown", {
    status: 409,
    code,
    params,
  })
}

describe("refusedSave (STY-149 S2, STY-186 D9)", () => {
  it("matches each conflict to the change sent in spreadsheet publish order", () => {
    const outcome = refusedSave(
      conflictError("roadmap.conflict", CONFLICT),
      CHANGES,
      REFUSAL_WRITE,
    )

    expect(outcome).toEqual({
      status: "refused",
      conflicts: [
        {
          subject: "roadmap",
          field: "title",
          base: "NHS Wales App",
          pending: "NHS App",
          current: "Their title",
        },
        {
          subject: "roadmap",
          field: "familyId",
          base: FAMILY_ID,
          pending: NEW_FAMILY,
          current: OTHER_FAMILY,
        },
        {
          subject: "item",
          item: BOOKING_EDIT,
          field: "tags",
          base: "Patients, Paper forms",
          pending: "Paper forms, Carers, Wheelchair users",
          current: "Carers, Patients",
          currentTags: [
            { id: CARERS, en: "Carers", cy: "Gofalwyr" },
            { id: PATIENTS, en: "Patients", cy: "Cleifion" },
          ],
        },
        {
          subject: "item",
          item: BOOKING_EDIT,
          field: "organisationIds",
          base: ORG_1,
          pending: [ORG_1, ORG_2].join(","),
          current: [ORG_1, ORG_3].join(","),
        },
        {
          subject: "item",
          item: BOOKING_EDIT,
          field: "details",
          base: "Choose a time\n- Morning",
          pending: "Choose a time\n- Morning\n-- Early",
          current: "Choose a time\n- Evening",
        },
        {
          subject: "item",
          item: PROXY_EDIT,
          field: "phase",
          base: "",
          pending: "Beta",
          current: "",
        },
        {
          subject: "removal",
          removal: WEARABLES_REMOVAL,
          current: { ...WEARABLES, phase: { en: "Beta", cy: "" } },
          fields: [{ field: "phase", base: "Alpha", current: "Beta" }],
        },
        {
          subject: "order",
          placement: "next",
          base: NEXT_ORDER.base,
          pending: NEXT_ORDER.items,
          current: [
            {
              item: { id: PROXY_RESPONSE.id },
              title: { en: "Proxy access", cy: "" },
            },
            {
              item: { id: BOOKING_RESPONSE.id },
              title: { en: "Book GP appointments", cy: "" },
            },
          ],
        },
      ],
      missingItems: [],
    } satisfies PublishOutcome)
  })

  it("matches each edited item that is gone as the very change sent", () => {
    const outcome = refusedSave(
      conflictError("roadmap.conflict", {
        ...CONFLICT,
        roadmapConflicts: [],
        itemConflicts: [],
        orderConflicts: [],
        removalConflicts: [],
        missingItemIds: [PROXY_RESPONSE.id],
      }),
      CHANGES,
      REFUSAL_WRITE,
    )

    expect(outcome).toEqual({
      status: "refused",
      conflicts: [],
      missingItems: [PROXY_EDIT],
    })
  })

  it("maps choice_not_listed to the family chosen, the tags by the names sent and the organisations", () => {
    const outcome = refusedSave(
      conflictError("roadmap.choice_not_listed", {
        fields: ["familyId"],
        items: [
          {
            itemId: BOOKING_RESPONSE.id,
            tagIds: [PAPER_FORMS],
            organisationIds: [ORG_2],
          },
          { itemId: NEW_ITEM, tagIds: [CARERS], organisationIds: [] },
        ],
      }),
      CHANGES,
      REFUSAL_WRITE,
    )

    expect(outcome).toEqual({
      status: "not-listed",
      unlisted: {
        fields: [{ field: "familyId", id: NEW_FAMILY }],
        tags: [
          { en: "Paper forms", cy: "Ffurflenni papur" },
          { en: "Carers", cy: "" },
        ],
        organisationIds: [ORG_2],
      },
    } satisfies PublishOutcome)
  })

  it.each([
    [
      "a conflict on a field not sent",
      conflictError("roadmap.conflict", {
        ...CONFLICT,
        roadmapConflicts: [{ field: "vision", current: null }],
      }),
    ],
    [
      "a conflict on an item not sent",
      conflictError("roadmap.conflict", {
        ...CONFLICT,
        missingItemIds: [id("ff")],
      }),
    ],
    [
      "tags that are not tags",
      conflictError("roadmap.conflict", {
        ...CONFLICT,
        itemConflicts: [
          { itemId: BOOKING_RESPONSE.id, field: "tagIds", current: "Carers" },
        ],
      }),
    ],
    ["conflict params of another shape", conflictError("roadmap.conflict", {})],
    [
      "a tag not sent no longer listed",
      conflictError("roadmap.choice_not_listed", {
        fields: [],
        items: [{ itemId: NEW_ITEM, tagIds: [id("fe")], organisationIds: [] }],
      }),
    ],
    [
      "a choice not chosen no longer listed",
      conflictError("roadmap.choice_not_listed", {
        fields: ["categoryId"],
        items: [],
      }),
    ],
    [
      "an item not sent given a choice no longer listed",
      conflictError("roadmap.choice_not_listed", {
        fields: [],
        items: [{ itemId: id("fd"), tagIds: [], organisationIds: [ORG_2] }],
      }),
    ],
    [
      "an organisation not sent no longer listed",
      conflictError("roadmap.choice_not_listed", {
        fields: [],
        items: [
          {
            itemId: BOOKING_RESPONSE.id,
            tagIds: [],
            organisationIds: [ORG_3],
          },
        ],
      }),
    ],
    [
      "nothing no longer listed",
      conflictError("roadmap.choice_not_listed", { fields: [], items: [] }),
    ],
    [
      "a conflict on nothing",
      conflictError("roadmap.conflict", {
        roadmapConflicts: [],
        itemConflicts: [],
        orderConflicts: [],
        removalConflicts: [],
        missingItemIds: [],
      }),
    ],
    [
      "a family that is not an ID",
      conflictError("roadmap.conflict", {
        ...CONFLICT,
        roadmapConflicts: [{ field: "familyId", current: "Community Care" }],
      }),
    ],
    [
      "a title that is none",
      conflictError("roadmap.conflict", {
        ...CONFLICT,
        roadmapConflicts: [{ field: "title", current: null }],
      }),
    ],
    [
      "a placement that is none of the six",
      conflictError("roadmap.conflict", {
        ...CONFLICT,
        itemConflicts: [
          {
            itemId: BOOKING_RESPONSE.id,
            field: "placement",
            current: "soon",
          },
        ],
      }),
    ],
  ])("rejects %s as outside the contract", (_name, error) => {
    expect(() => refusedSave(error, CHANGES, REFUSAL_WRITE)).toThrow(
      expect.objectContaining({ kind: "invalid-response" }),
    )
  })
})
