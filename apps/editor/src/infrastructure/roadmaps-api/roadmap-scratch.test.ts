import type {
  PutRoadmapScratchRequest,
  RoadmapTagResponse,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"
import { describe, expect, it } from "vitest"

import { undoRemoval } from "@/domain/roadmap/item-removal"
import {
  type ItemChanges,
  type ItemRemoval,
  markedUpdated,
  NO_CHANGES,
  type NewItem,
  type PlacementOrder,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { PendingTag } from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import {
  hydrateScratch,
  privateScratchWrite,
  scratchWrite,
} from "./roadmap-scratch"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import { createTestStoredScratchResponse } from "./testing/roadmap-scratch-response"
import { toRoadmapItem } from "./to-roadmap-item"

const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const id = (suffix: string) => `0190f1c2-0000-7000-8000-0000000000${suffix}`

const FAMILY_OLD = id("f1")
const FAMILY_NEW = id("f2")
const CATEGORY_OLD = id("c1")
const CATEGORY_NEW = id("c2")

const PATIENTS = id("01")
/** A retired tenant tag that an item already holds. */
const PAPER_FORMS = id("02")
const CARERS = id("03")
const CO_LEAD_TAG = id("04")

const ORG_1 = id("11")
const ORG_2 = id("12")
const ORG_3 = id("13")

const BOOKING_ID = id("a1")
const PROXY_ID = id("a2")
const WEARABLES_ID = id("a3")
const DELETED_BY_CO_LEAD_ID = id("a4")
const NEW_ITEM_ID = id("99")

const VERSION_1 = id("b1")
const UPDATED_AT = "2026-12-18T09:30:00Z"

const TENANT_TAGS: readonly RoadmapTagResponse[] = [
  { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
  { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
  { id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } },
  { id: CO_LEAD_TAG, name: { en: "Urgent", cy: null } },
]

const BOOKING = toRoadmapItem(
  createTestRoadmapItemResponse({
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
  }),
)

const PROXY = toRoadmapItem(
  createTestRoadmapItemResponse({
    id: PROXY_ID,
    placement: "next",
    position: 1,
    title: { en: "Proxy access", cy: null },
    description: { en: "Act for someone", cy: null },
    tags: [{ id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } }],
    organisationIds: [ORG_1, ORG_2],
  }),
)

const WEARABLES = toRoadmapItem(
  createTestRoadmapItemResponse({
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
  }),
)

function simulateServerStore(
  request: PutRoadmapScratchRequest,
  tenantTags: readonly RoadmapTagResponse[] = TENANT_TAGS,
  version = VERSION_1,
): StoredRoadmapScratchResponse {
  return createTestStoredScratchResponse(request, {
    tenantTags,
    version,
    updatedAt: UPDATED_AT,
  })
}

const BOOKING_EDIT: ItemChanges = {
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

const PROXY_EDIT: ItemChanges = {
  item: PROXY,
  position: 1,
  fields: {
    description: { base: "Act for someone", value: "" },
    // References "home visits" in lower case: must deduplicate with "Home Visits".
    tags: { base: "Carers", value: "home visits" },
  },
}

/** Dormant edit beneath WEARABLES_REMOVAL, referencing its own private tag. */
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

const NEXT_ORDER: PlacementOrder = {
  placement: "next",
  base: [{ id: PROXY_ID }, { id: DELETED_BY_CO_LEAD_ID }],
  items: [{ id: NEW_ITEM_ID }, { id: PROXY_ID }, { id: BOOKING_ID }],
}

const FULL_CHANGES: RoadmapChanges = markedUpdated(
  {
    roadmap: {
      title: { base: "NHS Wales App", value: " NHS App " },
      statusLabel: { base: "Live", value: "" },
      productLead: { base: "Alex Jones", value: "Sam Evans" },
      vision: { base: "", value: "One front door" },
      serviceDescription: { base: "Access care", value: "Access care online" },
      familyId: { base: FAMILY_OLD, value: FAMILY_NEW },
      categoryId: { base: CATEGORY_OLD, value: CATEGORY_NEW },
    },
    items: [BOOKING_EDIT, PROXY_EDIT, WEARABLES_DORMANT_EDIT],
    newItems: [VIDEO_CALLS],
    orders: [NEXT_ORDER],
    removals: [WEARABLES_REMOVAL],
  },
  "2026-12-18",
)

describe("privateScratchWrite and hydrateScratch round-trip (STY-225 S1, STY-186 D7–D10)", () => {
  it("preserves baseRevision, edited bases, removal bilingual baseline, dormant edits and pending tag IDs across changed shared data", () => {
    const first = privateScratchWrite({
      changes: FULL_CHANGES,
      baseRevision: 7,
      expectedVersion: null,
    })

    // All three item edits survive, including dormant edit beneath removal.
    expect(first.request.items).toHaveLength(3)
    expect(first.request.removals).toHaveLength(1)
    expect(first.request.expectedVersion).toBeNull()
    expect(first.request.baseRevision).toBe(7)
    // Four unique private tags: Wheelchair users, Home Visits (deduped with home visits),
    // Dormant only, and New item tag.
    expect(first.pendingTags.map(({ name }) => name.en)).toEqual([
      "Wheelchair users",
      "Home Visits",
      "Dormant only",
      "New item tag",
    ])
    for (const tag of first.pendingTags) {
      expect(tag.id).toMatch(UUID7)
    }

    // Save's scratchWrite still suppresses dormant edits beneath removals (STY-186 Starting point).
    const saveWrite = scratchWrite(
      FULL_CHANGES,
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

    // Co-lead changes every field, tag, Welsh text, details, placement and order of shared items.
    const changedSharedItems = [
      toRoadmapItem(
        createTestRoadmapItemResponse({
          id: WEARABLES_ID,
          placement: "now",
          position: 0,
          title: { en: "Co-lead wearables", cy: "Cymraeg newydd" },
          description: { en: "Co-lead description", cy: "Disgrifiad arall" },
          expectedOutcome: null,
          phase: { en: "Live", cy: null },
          tags: [{ id: CO_LEAD_TAG, name: { en: "Urgent", cy: null } }],
          organisationIds: [ORG_3],
          details: { en: "Different outline", cy: null },
        }),
      ),
      toRoadmapItem(
        createTestRoadmapItemResponse({
          id: BOOKING_ID,
          placement: "later",
          position: 1,
          title: { en: "Co-lead booking", cy: "Trefnu arall" },
          description: { en: "Co-lead booking desc", cy: "Gweld" },
          expectedOutcome: null,
          phase: null,
          tags: [{ id: CO_LEAD_TAG, name: { en: "Urgent", cy: null } }],
          organisationIds: [ORG_3],
          details: { en: "Evening only", cy: "Nos yn unig" },
        }),
      ),
      toRoadmapItem(
        createTestRoadmapItemResponse({
          id: PROXY_ID,
          placement: "now",
          position: 2,
          title: { en: "Co-lead proxy", cy: null },
          description: null,
          tags: [],
          organisationIds: [],
        }),
      ),
    ]

    const stored = simulateServerStore(first.request)
    const hydrated = hydrateScratch(stored, changedSharedItems)
    expect(hydrated.status).toBe("loaded")
    if (hydrated.status !== "loaded") return

    expect(hydrated.scratch.version).toBe(VERSION_1)
    expect(hydrated.scratch.baseRevision).toBe(7)
    expect(hydrated.scratch.updatedAt).toBe(Date.parse(UPDATED_AT))
    expect(hydrated.scratch.reconciliation).toEqual({
      droppedOrphanCount: 0,
      changed: false,
    })
    expect(hydrated.scratch.pendingTags).toEqual(first.pendingTags)

    // Positions follow the current shared items while bases come from the scratch.
    const hydratedBooking = hydrated.scratch.changes.items.find(
      ({ item }) => item.id === BOOKING_ID,
    )
    expect(hydratedBooking?.position).toBe(1)
    expect(hydratedBooking?.item.tags.map(({ id: tagId }) => tagId)).toEqual([
      PATIENTS,
      PAPER_FORMS,
    ])
    expect(hydratedBooking?.item.title.en).toBe("Book GP appointments")
    expect(hydratedBooking?.item.details.en).toEqual([
      { text: "Choose a time", level: 0 },
      { text: "Morning", level: 1 },
    ])

    // Removal baseline comes wholly from removal.baseline, untouched by co-lead edits.
    const hydratedRemoval = hydrated.scratch.changes.removals[0]
    expect(hydratedRemoval?.position).toBe(0)
    expect(hydratedRemoval?.item).toEqual(WEARABLES)

    // Undoing the removal restores the dormant edit with its original bases intact.
    const restored = undoRemoval(
      hydrated.scratch.changes,
      hydratedRemoval ?? expect.fail("missing removal"),
    )
    expect(restored.removals).toEqual([])
    expect(
      restored.items.find(({ item }) => item.id === WEARABLES_ID)?.fields,
    ).toEqual({
      title: { base: "Wearables", value: "Wearable devices" },
      tags: { base: "Paper forms", value: "Paper forms, Dormant only" },
    })

    // Re-serialising over the changed shared data produces the exact same payload and pending tag IDs.
    const second = privateScratchWrite({
      changes: hydrated.scratch.changes,
      baseRevision: hydrated.scratch.baseRevision,
      expectedVersion: hydrated.scratch.version,
      pendingTags: hydrated.scratch.pendingTags,
    })

    expect(second.request).toEqual({
      ...first.request,
      expectedVersion: VERSION_1,
    })
    expect(second.pendingTags).toEqual(first.pendingTags)
  })

  it("preserves non-overwrite lastUpdated, untrimmed bases, and Welsh names on hydrated newTags", () => {
    const pendingTag: PendingTag = {
      id: id("e1"),
      name: { en: "Clinic staff", cy: "Staff clinig" },
    }
    const changes: RoadmapChanges = {
      ...NO_CHANGES,
      roadmap: {
        title: { base: " Untrimmed title ", value: "Trimmed" },
        lastUpdated: { base: "2026-12-01", value: "2026-12-10" },
      },
      items: [
        {
          item: BOOKING,
          position: 0,
          fields: {
            tags: { base: "Patients, Paper forms", value: "Clinic staff" },
          },
        },
      ],
    }

    const first = privateScratchWrite({
      changes,
      baseRevision: 3,
      expectedVersion: null,
      pendingTags: [pendingTag],
    })
    expect(first.request.roadmap?.lastUpdated).toEqual({
      base: "2026-12-01",
      value: "2026-12-10",
    })
    expect(first.request.newTags).toEqual([
      { id: pendingTag.id, name: { en: "Clinic staff", cy: "Staff clinig" } },
    ])

    const hydrated = hydrateScratch(simulateServerStore(first.request), [
      BOOKING,
    ])
    expect(hydrated.status).toBe("loaded")
    if (hydrated.status !== "loaded") return

    expect(hydrated.scratch.changes.roadmap.title).toEqual({
      base: " Untrimmed title ",
      value: "Trimmed",
    })
    expect(hydrated.scratch.changes.roadmap.lastUpdated).toEqual({
      base: "2026-12-01",
      value: "2026-12-10",
    })
    expect(hydrated.scratch.pendingTags).toEqual([pendingTag])

    const second = privateScratchWrite({
      changes: hydrated.scratch.changes,
      baseRevision: hydrated.scratch.baseRevision,
      expectedVersion: VERSION_1,
      pendingTags: hydrated.scratch.pendingTags,
    })
    expect(second.request).toEqual({
      ...first.request,
      expectedVersion: VERSION_1,
    })
  })

  it("survives a tenant tag rename on the server without losing the tag's UUID", () => {
    const changes: RoadmapChanges = {
      ...NO_CHANGES,
      items: [
        {
          item: BOOKING,
          position: 0,
          fields: {
            tags: {
              base: "Patients, Paper forms",
              value: "Patients, Wheelchair users",
            },
          },
        },
      ],
    }
    const first = privateScratchWrite({
      changes,
      baseRevision: 4,
      expectedVersion: null,
    })

    const renamedTags: readonly RoadmapTagResponse[] = [
      { id: PATIENTS, name: { en: "NHS Patients", cy: "Cleifion GIG" } },
      { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
    ]
    const renamedBooking = toRoadmapItem(
      createTestRoadmapItemResponse({
        id: BOOKING_ID,
        tags: [...renamedTags],
      }),
    )

    const hydrated = hydrateScratch(
      simulateServerStore(first.request, renamedTags),
      [renamedBooking],
    )
    expect(hydrated.status).toBe("loaded")
    if (hydrated.status !== "loaded") return

    const second = privateScratchWrite({
      changes: hydrated.scratch.changes,
      baseRevision: hydrated.scratch.baseRevision,
      expectedVersion: VERSION_1,
      pendingTags: hydrated.scratch.pendingTags,
    })
    expect(second.request).toEqual({
      ...first.request,
      expectedVersion: VERSION_1,
    })
  })
})

describe("privateScratchWrite pending tag deduplication and pruning (STY-225 S1, STY-186 D2, D9–D10)", () => {
  it("reuses stable pending-tag UUIDv7s by normalised English name and deduplicates repeated tagIds", () => {
    const seeded: PendingTag = {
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

  it("prunes unused private pending tags when untagged from every item", () => {
    const kept: PendingTag = {
      id: id("e3"),
      name: { en: "Wheelchair users", cy: "" },
    }
    const untagged: PendingTag = {
      id: id("e4"),
      name: { en: "Home visits", cy: "" },
    }
    const changes: RoadmapChanges = {
      ...NO_CHANGES,
      items: [
        {
          item: PROXY,
          position: 0,
          fields: {
            tags: { base: "Carers", value: "Carers, Wheelchair users" },
          },
        },
      ],
    }

    const written = privateScratchWrite({
      changes,
      baseRevision: 5,
      expectedVersion: VERSION_1,
      pendingTags: [kept, untagged],
    })

    expect(written.request.newTags).toEqual([
      { id: kept.id, name: { en: "Wheelchair users", cy: null } },
    ])
    expect(written.pendingTags).toEqual([kept])
  })
})

describe("hydrateScratch orphan reconciliation and unreadable stored data (STY-225 S1, STY-186 D5, D8)", () => {
  it("drops orphaned active item edits, reports droppedOrphanCount and changed, and prunes their exclusive private tags", () => {
    const written = privateScratchWrite({
      changes: {
        ...NO_CHANGES,
        items: [BOOKING_EDIT, PROXY_EDIT],
      },
      baseRevision: 7,
      expectedVersion: null,
    })

    // Co-lead deleted BOOKING (which held "Wheelchair users") while PROXY remains (holding "Home Visits").
    const hydrated = hydrateScratch(simulateServerStore(written.request), [
      PROXY,
    ])
    expect(hydrated.status).toBe("loaded")
    if (hydrated.status !== "loaded") return

    expect(hydrated.scratch.reconciliation).toEqual({
      droppedOrphanCount: 1,
      changed: true,
    })
    expect(hydrated.scratch.changes.items.map(({ item }) => item.id)).toEqual([
      PROXY_ID,
    ])
    expect(hydrated.scratch.pendingTags.map(({ name }) => name.en)).toEqual([
      "Home Visits",
    ])
  })

  it("drops converged removals with their dormant edits without counting them as dropped orphan edits, pruning dormant-only private tags", () => {
    const written = privateScratchWrite({
      changes: {
        ...NO_CHANGES,
        items: [PROXY_EDIT, WEARABLES_DORMANT_EDIT],
        removals: [WEARABLES_REMOVAL],
      },
      baseRevision: 7,
      expectedVersion: null,
    })

    // Co-lead already deleted WEARABLES; PROXY remains.
    const hydrated = hydrateScratch(simulateServerStore(written.request), [
      PROXY,
    ])
    expect(hydrated.status).toBe("loaded")
    if (hydrated.status !== "loaded") return

    expect(hydrated.scratch.reconciliation).toEqual({
      droppedOrphanCount: 0,
      changed: true,
    })
    expect(hydrated.scratch.changes.removals).toEqual([])
    expect(hydrated.scratch.changes.items.map(({ item }) => item.id)).toEqual([
      PROXY_ID,
    ])
    expect(hydrated.scratch.pendingTags.map(({ name }) => name.en)).toEqual([
      "home visits",
    ])
  })

  it("prunes unreferenced newTags in a stored scratch and marks reconciliation changed", () => {
    const stored = simulateServerStore({
      baseRevision: 7,
      expectedVersion: null,
      roadmap: { title: { base: "Old", value: "New" } },
      items: [],
      newItems: [],
      orders: [],
      removals: [],
      newTags: [{ id: id("e9"), name: { en: "Unused tag", cy: null } }],
    })

    const hydrated = hydrateScratch(stored, [BOOKING])
    expect(hydrated.status).toBe("loaded")
    if (hydrated.status !== "loaded") return

    expect(hydrated.scratch.pendingTags).toEqual([])
    expect(hydrated.scratch.reconciliation).toEqual({
      droppedOrphanCount: 0,
      changed: true,
    })
  })

  it.each([
    [
      "item tagIds.base",
      (base: StoredRoadmapScratchResponse): StoredRoadmapScratchResponse => ({
        ...base,
        tags: [],
      }),
    ],
    [
      "item tagIds.value",
      (base: StoredRoadmapScratchResponse): StoredRoadmapScratchResponse => ({
        ...base,
        payload: {
          ...base.payload,
          newTags: [],
        },
      }),
    ],
    [
      "newItem tagIds",
      (): StoredRoadmapScratchResponse =>
        simulateServerStore(
          {
            baseRevision: 7,
            expectedVersion: null,
            newItems: [
              {
                id: NEW_ITEM_ID,
                title: "Video",
                placement: "now",
                tagIds: [id("de")],
              },
            ],
          },
          [],
        ),
    ],
    [
      "removal baseline tagIds",
      (): StoredRoadmapScratchResponse =>
        simulateServerStore(
          {
            baseRevision: 7,
            expectedVersion: null,
            removals: [
              {
                itemId: WEARABLES_ID,
                baseline: {
                  placement: "later",
                  title: { en: "Wearables", cy: null },
                  tagIds: [id("df")],
                },
              },
            ],
          },
          [],
        ),
    ],
    [
      "item tagIds.base pointing at a pending newTag ID",
      (): StoredRoadmapScratchResponse =>
        simulateServerStore(
          {
            baseRevision: 7,
            expectedVersion: null,
            items: [
              {
                itemId: BOOKING_ID,
                fields: { tagIds: { base: [id("e8")], value: [] } },
              },
            ],
            newTags: [{ id: id("e8"), name: { en: "Pending only", cy: null } }],
          },
          TENANT_TAGS,
        ),
    ],
  ])(
    "returns unreadable when a surviving %s UUID resolves to neither tags nor newTags",
    (_where, build) => {
      const written = privateScratchWrite({
        changes: {
          ...NO_CHANGES,
          items: [
            {
              item: BOOKING,
              position: 0,
              fields: {
                tags: { base: "Patients, Paper forms", value: "Private tag" },
              },
            },
          ],
        },
        baseRevision: 7,
        expectedVersion: null,
      })
      const broken = build(simulateServerStore(written.request))

      expect(hydrateScratch(broken, [BOOKING, WEARABLES])).toEqual({
        status: "unreadable",
      })
    },
  )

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
  })
})
