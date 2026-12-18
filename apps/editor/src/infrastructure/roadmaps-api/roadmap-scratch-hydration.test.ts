import type {
  PutRoadmapScratchRequest,
  RoadmapTagResponse,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"
import { describe, expect, it } from "vitest"

import { undoRemoval } from "@/domain/roadmap/item-removal"
import {
  markedUpdated,
  NO_CHANGES,
  type PlacementOrder,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"

import { privateScratchWrite } from "./roadmap-scratch"
import { hydrateScratch } from "./roadmap-scratch-hydration"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import {
  BOOKING,
  BOOKING_EDIT,
  BOOKING_ID,
  CARERS,
  CATEGORY_NEW,
  CATEGORY_OLD,
  CO_LEAD_TAG,
  DELETED_BY_CO_LEAD_ID,
  FAMILY_NEW,
  FAMILY_OLD,
  NEW_ITEM_ID,
  ORG_3,
  PAPER_FORMS,
  PATIENTS,
  PROXY,
  PROXY_EDIT,
  PROXY_ID,
  scratchTestId,
  simulateServerStore,
  TENANT_TAGS,
  UPDATED_AT_1,
  VERSION_1,
  VIDEO_CALLS,
  WEARABLES,
  WEARABLES_DORMANT_EDIT,
  WEARABLES_ID,
  WEARABLES_REMOVAL,
} from "./testing/scratch-fixtures"
import { toRoadmapItem } from "./to-roadmap-item"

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

describe("hydrateScratch round-trip over changed shared data (STY-225 S1, STY-186 D7–D10)", () => {
  it("preserves baseRevision, edited bases, removal bilingual baseline, dormant edits and pending tag IDs across changed shared data", () => {
    const first = privateScratchWrite({
      changes: FULL_CHANGES,
      baseRevision: 7,
      expectedVersion: null,
    })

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
    expect(hydrated.scratch.updatedAt).toBe(Date.parse(UPDATED_AT_1))
    expect(hydrated.scratch.reconciliation).toEqual({
      droppedOrphanCount: 0,
      changed: false,
    })
    expect(hydrated.scratch.pendingTags).toEqual(first.pendingTags)
    expect(hydrated.scratch.resolvedTags).toEqual([])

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
      resolvedTags: hydrated.scratch.resolvedTags,
    })

    expect(second.request).toEqual({
      ...first.request,
      expectedVersion: VERSION_1,
    })
    expect(second.pendingTags).toEqual(first.pendingTags)
    expect(second.resolvedTags).toEqual([])
  })

  it("preserves non-overwrite lastUpdated, untrimmed bases, and Welsh names on hydrated newTags", () => {
    const pendingTag: ScratchTag = {
      id: scratchTestId("e1"),
      en: "Clinic staff",
      cy: "Staff clinig",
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
      resolvedTags: hydrated.scratch.resolvedTags,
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
      resolvedTags: hydrated.scratch.resolvedTags,
    })
    expect(second.request).toEqual({
      ...first.request,
      expectedVersion: VERSION_1,
    })
  })

  it("preserves resolved tenant tag UUIDs held only in tagIds.value or newItems[].tagIds across hydrate -> write, even after a server-side rename", () => {
    const storedFromConflictedSave: PutRoadmapScratchRequest = {
      baseRevision: 6,
      expectedVersion: null,
      roadmap: {},
      items: [
        {
          itemId: BOOKING_ID,
          fields: {
            // CARERS is a tenant tag in value that was absent from BOOKING's tagIds.base.
            tagIds: { base: [PATIENTS], value: [PATIENTS, CARERS] },
          },
        },
      ],
      newItems: [
        {
          id: NEW_ITEM_ID,
          title: "Video calls",
          placement: "next",
          description: null,
          expectedOutcome: null,
          phase: null,
          details: null,
          tagIds: [CARERS],
          organisationIds: [],
        },
      ],
      orders: [],
      removals: [],
      newTags: [],
    }

    const renamedTenantTags: readonly RoadmapTagResponse[] = [
      { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
      { id: CARERS, name: { en: "Unpaid carers", cy: "Gofalwyr di-dâl" } },
    ]

    const hydrated = hydrateScratch(
      simulateServerStore(storedFromConflictedSave, renamedTenantTags),
      [BOOKING],
    )
    expect(hydrated.status).toBe("loaded")
    if (hydrated.status !== "loaded") return

    // Base item tags keep only tagIds.base (PATIENTS), never CARERS.
    expect(
      hydrated.scratch.changes.items[0]?.item.tags.map((t) => t.id),
    ).toEqual([PATIENTS])
    expect(hydrated.scratch.changes.items[0]?.fields.tags).toEqual({
      base: "Patients",
      value: "Patients, Unpaid carers",
    })
    expect(hydrated.scratch.changes.newItems[0]?.values.tags).toBe(
      "Unpaid carers",
    )
    expect(hydrated.scratch.pendingTags).toEqual([])
    expect(hydrated.scratch.resolvedTags).toEqual([
      { id: CARERS, en: "Unpaid carers", cy: "Gofalwyr di-dâl" },
    ])
    expect(hydrated.scratch.reconciliation).toEqual({
      droppedOrphanCount: 0,
      changed: false,
    })

    const second = privateScratchWrite({
      changes: hydrated.scratch.changes,
      baseRevision: hydrated.scratch.baseRevision,
      expectedVersion: VERSION_1,
      pendingTags: hydrated.scratch.pendingTags,
      resolvedTags: hydrated.scratch.resolvedTags,
    })

    expect(second.request).toEqual({
      ...storedFromConflictedSave,
      expectedVersion: VERSION_1,
    })
    expect(second.pendingTags).toEqual([])
    expect(second.resolvedTags).toEqual(hydrated.scratch.resolvedTags)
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
    expect(hydrated.scratch.pendingTags.map(({ en }) => en)).toEqual([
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
    expect(hydrated.scratch.pendingTags.map(({ en }) => en)).toEqual([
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
      newTags: [
        { id: scratchTestId("e9"), name: { en: "Unused tag", cy: null } },
      ],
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
      "missing tenant tag for item tagIds.base",
      (base: StoredRoadmapScratchResponse): StoredRoadmapScratchResponse => ({
        ...base,
        tags: [],
      }),
    ],
    [
      "missing newTag for item tagIds.value",
      (base: StoredRoadmapScratchResponse): StoredRoadmapScratchResponse => ({
        ...base,
        payload: {
          ...base.payload,
          newTags: [],
        },
      }),
    ],
  ])("returns unreadable when a written scratch loses %s", (_where, mutate) => {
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

    expect(
      hydrateScratch(mutate(simulateServerStore(written.request)), [
        BOOKING,
        WEARABLES,
      ]),
    ).toEqual({ status: "unreadable" })
  })

  it.each([
    [
      "unresolvable newItem tagIds",
      () =>
        simulateServerStore(
          {
            baseRevision: 7,
            expectedVersion: null,
            newItems: [
              {
                id: NEW_ITEM_ID,
                title: "Video",
                placement: "now",
                tagIds: [scratchTestId("de")],
              },
            ],
          },
          [],
        ),
    ],
    [
      "unresolvable removal baseline tagIds",
      () =>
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
                  tagIds: [scratchTestId("df")],
                },
              },
            ],
          },
          [],
        ),
    ],
    [
      "item tagIds.base pointing at a pending newTag ID",
      () =>
        simulateServerStore(
          {
            baseRevision: 7,
            expectedVersion: null,
            items: [
              {
                itemId: BOOKING_ID,
                fields: { tagIds: { base: [scratchTestId("e8")], value: [] } },
              },
            ],
            newTags: [
              {
                id: scratchTestId("e8"),
                name: { en: "Pending only", cy: null },
              },
            ],
          },
          TENANT_TAGS,
        ),
    ],
    [
      "duplicate stored.tags ID",
      (): StoredRoadmapScratchResponse => ({
        ...simulateServerStore({ baseRevision: 7, expectedVersion: null }, []),
        tags: [
          { id: PATIENTS, name: { en: "Patients", cy: null } },
          { id: PATIENTS, name: { en: "Patients duplicate", cy: null } },
        ],
      }),
    ],
    [
      "blank stored.tags English name",
      (): StoredRoadmapScratchResponse => ({
        ...simulateServerStore({ baseRevision: 7, expectedVersion: null }, []),
        tags: [{ id: PATIENTS, name: { en: "   ", cy: null } }],
      }),
    ],
    [
      "two tenant tag IDs sharing one normalised name key in tagIds.value",
      () =>
        simulateServerStore(
          {
            baseRevision: 7,
            expectedVersion: null,
            items: [
              {
                itemId: BOOKING_ID,
                fields: { tagIds: { base: [], value: [CARERS, CO_LEAD_TAG] } },
              },
            ],
          },
          [
            { id: CARERS, name: { en: "Home Visits", cy: null } },
            { id: CO_LEAD_TAG, name: { en: "home   visits", cy: null } },
          ],
        ),
    ],
    [
      "duplicate newTags ID",
      () =>
        simulateServerStore({
          baseRevision: 7,
          expectedVersion: null,
          newTags: [
            { id: scratchTestId("e7"), name: { en: "One", cy: null } },
            { id: scratchTestId("e7"), name: { en: "Two", cy: null } },
          ],
        }),
    ],
    [
      "blank roadmap title",
      () =>
        simulateServerStore({
          baseRevision: 7,
          expectedVersion: null,
          roadmap: { title: { base: "NHS Wales App", value: "   " } },
        }),
    ],
    [
      "blank item title",
      () =>
        simulateServerStore({
          baseRevision: 7,
          expectedVersion: null,
          items: [
            {
              itemId: BOOKING_ID,
              fields: { title: { base: "Book GP appointments", value: " " } },
            },
          ],
        }),
    ],
    [
      "blank new item title",
      () =>
        simulateServerStore({
          baseRevision: 7,
          expectedVersion: null,
          newItems: [
            {
              id: NEW_ITEM_ID,
              title: "  ",
              placement: "now",
            },
          ],
        }),
    ],
    [
      "blank removal baseline title",
      () =>
        simulateServerStore({
          baseRevision: 7,
          expectedVersion: null,
          removals: [
            {
              itemId: WEARABLES_ID,
              baseline: {
                placement: "later",
                title: { en: "  ", cy: null },
              },
            },
          ],
        }),
    ],
  ])(
    "returns unreadable for malformed stored payload (%s)",
    (_where, build) => {
      expect(hydrateScratch(build(), [BOOKING, WEARABLES])).toEqual({
        status: "unreadable",
      })
    },
  )
})
