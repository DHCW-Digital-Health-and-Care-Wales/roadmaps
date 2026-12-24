import { describe, expect, it } from "vitest"

import {
  NO_CHANGES,
  type UnlistedChoices,
} from "@/domain/roadmap/roadmap-changes"
import {
  MEDICINES_AND_DIAGNOSTICS,
  RETIRED_CATEGORY,
  TEST_CATEGORIES,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import {
  RETIRED_ORGANISATION,
  TEST_ORGANISATIONS,
} from "@/domain/roadmap/testing/test-organisations"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import { editItem } from "./pending-changes"
import { type ChoiceLists, retiredTags, unlistedNames } from "./unlisted-names"

const LISTS: ChoiceLists = {
  families: TEST_FAMILIES,
  categories: [...TEST_CATEGORIES, RETIRED_CATEGORY],
  organisations: [...TEST_ORGANISATIONS, RETIRED_ORGANISATION],
}

const CARERS = { en: "Carers", cy: "Gofalwyr" }
const BOOKING = { en: "Book appointments", cy: "" }
const RESULTS = { en: "See test results", cy: "" }

const UNLISTED: UnlistedChoices = {
  fields: [
    { field: "categoryId", id: RETIRED_CATEGORY.id },
    { field: "familyId", id: MEDICINES_AND_DIAGNOSTICS.id },
  ],
  items: [
    {
      itemId: "booking",
      title: BOOKING,
      tags: [CARERS],
      organisationIds: [RETIRED_ORGANISATION.id, "cavuhb"],
    },
    {
      itemId: "results",
      title: RESULTS,
      tags: [],
      organisationIds: ["sbuhb"],
    },
  ],
}

describe("unlistedNames (STY-149 S3, STY-271 S3)", () => {
  it("names the roadmap's choices, then each item's tags and organisations beside its title, organisations by their short names", () => {
    expect(unlistedNames(UNLISTED, LISTS)).toEqual([
      { list: "family", names: [MEDICINES_AND_DIAGNOSTICS.name] },
      { list: "category", names: [RETIRED_CATEGORY.name] },
      { list: "tags", item: BOOKING, names: [CARERS] },
      {
        list: "organisations",
        item: BOOKING,
        names: [
          RETIRED_ORGANISATION.shortName,
          { en: "Cardiff and Vale", cy: "Caerdydd a’r Fro" },
        ],
      },
      {
        list: "organisations",
        item: RESULTS,
        names: [{ en: "Swansea Bay", cy: "Bae Abertawe" }],
      },
    ])
  })

  it.each([
    [
      "none of its lists cached",
      { families: undefined, categories: undefined, organisations: undefined },
    ],
    [
      "lists that no longer name them",
      { families: [], categories: [], organisations: [] },
    ],
  ])(
    "leaves out a family and a category it can't name, but says which items have an organisation it can't, given %s",
    (_name, lists) => {
      expect(unlistedNames(UNLISTED, lists)).toEqual([
        { list: "tags", item: BOOKING, names: [CARERS] },
        { list: "organisations", item: BOOKING, names: [null] },
        { list: "organisations", item: RESULTS, names: [null] },
      ])
    },
  )

  it("titles an item as its card shows it now: as a co-lead renamed it, but for a title edited here", () => {
    const booking = createTestRoadmapItem("Book appointments", {
      id: "booking",
    })
    const results = createTestRoadmapItem("See test results", { id: "results" })
    const renamed = { en: "Results in the app", cy: "Canlyniadau yn yr ap" }
    const page = {
      items: [
        { ...booking, title: { en: "Book a visit", cy: "Trefnu ymweliad" } },
        { ...results, title: renamed },
      ],
      changes: editItem(
        editItem(NO_CHANGES, undefined, booking, 0, { title: "Bookings" }),
        undefined,
        results,
        1,
        { organisationIds: "sbuhb" },
      ),
    }
    const edited = { en: "Bookings", cy: "Trefnu ymweliad" }

    expect(
      unlistedNames({ ...UNLISTED, fields: [] }, LISTS, page).map(
        (each) => "item" in each && each.item,
      ),
    ).toEqual([edited, edited, renamed])
    expect(retiredTags(UNLISTED.items, page)).toEqual([
      { item: edited, names: [CARERS] },
    ])
  })
})
