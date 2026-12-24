import { describe, expect, it } from "vitest"

import type { UnlistedChoices } from "@/domain/roadmap/roadmap-changes"
import {
  GP_AND_COMMUNITY_SERVICES,
  MEDICINES_AND_DIAGNOSTICS,
  TEST_CATEGORIES,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"

import { type ChoiceLists, unlistedNames } from "./unlisted-names"

const LISTS: ChoiceLists = {
  families: TEST_FAMILIES,
  categories: TEST_CATEGORIES,
  organisations: TEST_ORGANISATIONS,
}

const NONE: UnlistedChoices = { fields: [], tags: [], organisationIds: [] }

const CARERS = { en: "Carers", cy: "Gofalwyr" }

describe("unlistedNames (STY-149 S3)", () => {
  it("names each list's choices, in the order the notice says them, organisations by their short names", () => {
    expect(
      unlistedNames(
        {
          fields: [
            { field: "categoryId", id: GP_AND_COMMUNITY_SERVICES.id },
            { field: "familyId", id: MEDICINES_AND_DIAGNOSTICS.id },
          ],
          tags: [CARERS],
          organisationIds: ["sbuhb", "cavuhb"],
        },
        LISTS,
      ),
    ).toEqual([
      { list: "family", names: [MEDICINES_AND_DIAGNOSTICS.name] },
      { list: "category", names: [GP_AND_COMMUNITY_SERVICES.name] },
      { list: "tags", names: [CARERS] },
      {
        list: "organisations",
        names: [
          { en: "Swansea Bay", cy: "Bae Abertawe" },
          { en: "Cardiff and Vale", cy: "Caerdydd a’r Fro" },
        ],
      },
    ])
  })

  it.each([
    ["none of its lists cached", {}],
    [
      "lists that no longer name them",
      { families: [], categories: [], organisations: [] },
    ],
  ])(
    "names no choice it can't, leaving out the lists with none left, given %s",
    (_name, lists) => {
      expect(
        unlistedNames(
          {
            fields: [
              { field: "familyId", id: MEDICINES_AND_DIAGNOSTICS.id },
              { field: "categoryId", id: GP_AND_COMMUNITY_SERVICES.id },
            ],
            tags: [CARERS],
            organisationIds: ["sbuhb", "retired-organisation"],
          },
          {
            families: undefined,
            categories: undefined,
            organisations: undefined,
            ...lists,
          },
        ),
      ).toEqual([{ list: "tags", names: [CARERS] }])
    },
  )

  it("names nothing for nothing no longer listed", () => {
    expect(unlistedNames(NONE, LISTS)).toEqual([])
  })
})
