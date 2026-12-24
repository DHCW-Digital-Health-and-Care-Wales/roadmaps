import { describe, expect, it } from "vitest"

import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import { privateScratchWrite, saveRefusalWrite } from "./roadmap-scratch"
import {
  BOOKING,
  BOOKING_EDIT,
  BOOKING_ID,
  CARERS,
  PAPER_FORMS,
  PATIENTS,
  PROXY,
  PROXY_EDIT,
  PROXY_ID,
  scratchTestId,
  VERSION_1,
  VIDEO_CALLS,
  WEARABLES_DORMANT_EDIT,
  WEARABLES_ID,
  WEARABLES_REMOVAL,
} from "./testing/scratch-fixtures"

const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe("privateScratchWrite (STY-225 S1, STY-186 D2, D9–D10)", () => {
  it("preserves dormant edits beneath removals while saveRefusalWrite keeps suppressing them", () => {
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
    expect(privateWrite.pendingTags.map(({ en }) => en)).toEqual([
      "Wheelchair users",
      "Home Visits",
      "Dormant only",
      "New item tag",
    ])
    for (const tag of privateWrite.pendingTags) {
      expect(tag.id).toMatch(UUID7)
    }

    const refusalWrite = saveRefusalWrite(changes, privateWrite.pendingTags)
    expect(refusalWrite.request.items?.map(({ itemId }) => itemId)).toEqual([
      BOOKING_ID,
      PROXY_ID,
    ])
  })

  it("reuses stable pending-tag UUIDv7s by normalised English name and deduplicates repeated tagIds", () => {
    const seeded: ScratchTag = {
      id: scratchTestId("e2"),
      en: "Home Visits",
      cy: "",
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
      id: scratchTestId("e3"),
      en: "Wheelchair users",
      cy: "",
    }
    const untaggedPending: ScratchTag = {
      id: scratchTestId("e4"),
      en: "Home visits",
      cy: "",
    }
    const keptResolved: ScratchTag = {
      id: PATIENTS,
      en: "Patients",
      cy: "Cleifion",
    }
    const untaggedResolved: ScratchTag = {
      id: PAPER_FORMS,
      en: "Paper forms",
      cy: "Ffurflenni papur",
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
      en: "Carers",
      cy: "Gofalwyr",
    }
    const collidingPending: ScratchTag = {
      id: scratchTestId("e5"),
      en: "carers",
      cy: "",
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

  it("refuses to name a new tag with a character that cannot be seen, but sends a listed one by its ID (CHO-080 D5)", () => {
    const listed: ScratchTag = { id: PATIENTS, en: "Pati\u200bents", cy: "" }
    const write = (value: string, pendingTags: readonly ScratchTag[] = []) =>
      privateScratchWrite({
        changes: {
          ...NO_CHANGES,
          items: [
            {
              item: PROXY,
              position: 0,
              fields: { tags: { base: "Carers", value } },
            },
          ],
        },
        baseRevision: 7,
        expectedVersion: null,
        pendingTags,
        resolvedTags: [listed],
      })

    const { request } = write(listed.en)
    expect(request.items?.[0]?.fields.tagIds?.value).toEqual([PATIENTS])
    expect(request.newTags).toEqual([])

    expect(() => write("Sta\u202eff")).toThrow(AppError)
    expect(() =>
      write("Staff", [
        { id: scratchTestId("e7"), en: "Staff", cy: "Sta\u202eff" },
      ]),
    ).toThrow(AppError)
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
          { id: scratchTestId("e6"), en: "One", cy: "" },
          { id: scratchTestId("e6"), en: "Two", cy: "" },
        ],
      }),
    ).toThrow(AppError)
  })
})
