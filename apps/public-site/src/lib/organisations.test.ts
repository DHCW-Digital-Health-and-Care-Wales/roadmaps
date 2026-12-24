import { describe, expect, it } from "vitest"
import { SHEET_ORGANISATIONS } from "../../scripts/sheet-lists"
import { organisationDirectory } from "./organisations"
import type { OrganisationRef, Roadmap } from "./types"

const ref = (
  key: string,
  { national = false, name = `${key} name` } = {},
): OrganisationRef => ({
  key,
  shortName: { en: `${key} short`, cy: "" },
  name: { en: name, cy: "" },
  national,
})

const withOrganisations = (organisations: OrganisationRef[]) =>
  ({ organisations }) as Roadmap

const listed = (...roadmaps: OrganisationRef[][]) =>
  organisationDirectory(roadmaps.map(withOrganisations)).map((o) => [
    o.key,
    o.group,
  ])

describe("organisationDirectory", () => {
  // Every live filter URL holds one of these keys, so none may change.
  it("keeps each built-in organisation's key, group and order", () => {
    expect(
      listed(SHEET_ORGANISATIONS.map((o) => o.organisation).reverse()),
    ).toEqual([
      ["national", "all-wales"],
      ["abuhb", "health-boards"],
      ["bcuhb", "health-boards"],
      ["cavuhb", "health-boards"],
      ["ctmuhb", "health-boards"],
      ["hduhb", "health-boards"],
      ["pthb", "health-boards"],
      ["sbuhb", "health-boards"],
      ["vunhst", "nhs-trusts"],
      ["wast", "nhs-trusts"],
      ["phw", "nhs-trusts"],
      ["heiw", "special-health-authorities"],
      ["dhcw", "special-health-authorities"],
      ["pi", "other-nhs-wales-bodies"],
    ])
  })

  it("lists each organisation once, built-in ones first in their group and the rest by name", () => {
    expect(
      listed(
        [ref("pi"), ref("zzz", { name: "Alpha" }), ref("cavuhb")],
        [
          ref("cavuhb"),
          ref("islands", { national: true }),
          ref("aaa", { name: "zulu" }),
        ],
        [ref("national", { national: true }), ref("cavuhb-2")],
      ),
    ).toEqual([
      ["national", "all-wales"],
      ["islands", "all-wales"],
      ["cavuhb", "health-boards"],
      ["pi", "other-nhs-wales-bodies"],
      ["zzz", "other-nhs-wales-bodies"],
      ["cavuhb-2", "other-nhs-wales-bodies"],
      ["aaa", "other-nhs-wales-bodies"],
    ])
  })
})
