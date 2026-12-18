import type {
  PutRoadmapScratchRequest,
  RoadmapTagResponse,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"

import type {
  ItemChanges,
  ItemRemoval,
  NewItem,
} from "@/domain/roadmap/roadmap-changes"

import { toRoadmapItem } from "../to-roadmap-item"
import { createTestRoadmapItemResponse } from "./roadmap-item-response"
import { createTestStoredScratchResponse } from "./roadmap-scratch-response"

/** Deterministic UUIDv7-shaped ID for scratch conversion and repository tests. */
export const scratchTestId = (suffix: string) =>
  `0190f1c2-0000-7000-8000-0000000000${suffix}`

export const FAMILY_OLD = scratchTestId("f1")
export const FAMILY_NEW = scratchTestId("f2")
export const CATEGORY_OLD = scratchTestId("c1")
export const CATEGORY_NEW = scratchTestId("c2")

export const PATIENTS = scratchTestId("01")
/** A retired tenant tag that an item already holds. */
export const PAPER_FORMS = scratchTestId("02")
export const CARERS = scratchTestId("03")
export const CO_LEAD_TAG = scratchTestId("04")

export const ORG_1 = scratchTestId("11")
export const ORG_2 = scratchTestId("12")
export const ORG_3 = scratchTestId("13")

export const BOOKING_ID = scratchTestId("a1")
export const PROXY_ID = scratchTestId("a2")
export const WEARABLES_ID = scratchTestId("a3")
export const DELETED_BY_CO_LEAD_ID = scratchTestId("a4")
export const NEW_ITEM_ID = scratchTestId("99")

export const VERSION_1 = scratchTestId("b1")
export const VERSION_2 = scratchTestId("b2")
export const UPDATED_AT_1 = "2026-12-18T09:00:00Z"
export const UPDATED_AT_2 = "2026-12-18T09:05:00Z"

export const TENANT_TAGS: readonly RoadmapTagResponse[] = [
  { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
  { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
  { id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } },
  { id: CO_LEAD_TAG, name: { en: "Urgent", cy: null } },
]

export const BOOKING_RESPONSE = createTestRoadmapItemResponse({
  id: BOOKING_ID,
  placement: "now",
  position: 0,
  title: { en: "Book GP appointments", cy: "Trefnu apwyntiadau" },
  description: { en: "See and book", cy: "Gweld a threfnu" },
  expectedOutcome: { en: "Fewer calls", cy: "Llai o alwadau" },
  phase: { en: "Beta", cy: null },
  tags: [
    { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
    { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
  ],
  organisationIds: [ORG_1],
  details: { en: "Choose a time\n- Morning", cy: "Dewiswch amser" },
})

export const PROXY_RESPONSE = createTestRoadmapItemResponse({
  id: PROXY_ID,
  placement: "next",
  position: 1,
  title: { en: "Proxy access", cy: null },
  description: { en: "Act for someone", cy: null },
  tags: [{ id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } }],
  organisationIds: [ORG_1, ORG_2],
})

export const WEARABLES_RESPONSE = createTestRoadmapItemResponse({
  id: WEARABLES_ID,
  placement: "later",
  position: 2,
  title: { en: "Wearables", cy: "Dyfeisiau gwisgadwy" },
  description: { en: "Track vitals", cy: "Olrhain arwyddion" },
  expectedOutcome: { en: "Remote care", cy: "Gofal o bell" },
  phase: { en: "Alpha", cy: "Alffa" },
  tags: [
    { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
  ],
  organisationIds: [ORG_2],
  details: { en: "Steps\n- Heart rate", cy: "Camau\n- Cyfradd y galon" },
})

export const BOOKING = toRoadmapItem(BOOKING_RESPONSE)
export const PROXY = toRoadmapItem(PROXY_RESPONSE)
export const WEARABLES = toRoadmapItem(WEARABLES_RESPONSE)

export const BOOKING_EDIT: ItemChanges = {
  item: BOOKING,
  position: 0,
  fields: {
    title: { base: "Book GP appointments", value: " Book appointments " },
    description: { base: "See and book", value: "" },
    expectedOutcome: { base: "Fewer calls", value: "Faster booking" },
    phase: { base: "Beta", value: "Live" },
    placement: { base: "now", value: "next" },
    // Keeps retired Paper forms, adds two private tags (one with irregular spacing).
    tags: {
      base: "Patients, Paper forms",
      value: "Paper forms, Wheelchair users,  Home   Visits ",
    },
    organisationIds: { base: ORG_1, value: [ORG_2, ORG_1].join(",") },
    details: {
      base: "Choose a time\n- Morning",
      value: "Choose a time\n- Morning\n-- Early",
    },
  },
}

export const PROXY_EDIT: ItemChanges = {
  item: PROXY,
  position: 1,
  fields: {
    description: { base: "Act for someone", value: "" },
    // References "home visits" in lower case: must deduplicate with "Home Visits".
    tags: { base: "Carers", value: "home visits" },
  },
}

/** Dormant edit beneath WEARABLES_REMOVAL, referencing its own private tag. */
export const WEARABLES_DORMANT_EDIT: ItemChanges = {
  item: WEARABLES,
  position: 2,
  fields: {
    title: { base: "Wearables", value: "Wearable devices" },
    tags: { base: "Paper forms", value: "Paper forms, Dormant only" },
  },
}

export const WEARABLES_REMOVAL: ItemRemoval = { item: WEARABLES, position: 2 }

export const VIDEO_CALLS: NewItem = {
  id: NEW_ITEM_ID,
  values: {
    title: "Video calls",
    description: "Remote consultations",
    expectedOutcome: "Less travel",
    phase: "Discovery",
    placement: "next",
    // Shares "Wheelchair users" with BOOKING_EDIT and adds one tag of its own.
    tags: "wheelchair users, New item tag",
    organisationIds: [ORG_2, ORG_1].join(","),
    details: "Clinics\n- Outpatients",
  },
}

/** Simulates the server storing a `PUT …/scratch` payload and returning `GET …/scratch`. */
export function simulateServerStore(
  request: PutRoadmapScratchRequest,
  tenantTags: readonly RoadmapTagResponse[] = TENANT_TAGS,
  version = VERSION_1,
  updatedAt = UPDATED_AT_1,
): StoredRoadmapScratchResponse {
  return createTestStoredScratchResponse(request, {
    tenantTags,
    version,
    updatedAt,
  })
}
