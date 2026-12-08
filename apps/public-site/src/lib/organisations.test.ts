import { describe, expect, it } from "vitest"
import { organisationDirectory, organisationId } from "./organisations"
import type { OrganisationRef, Roadmap } from "./types"

const ref = (code: string, national = false): OrganisationRef => ({
  code,
  shortName: { en: `${code} short`, cy: "" },
  name: { en: `${code} name`, cy: "" },
  national,
})

const withOrganisations = (organisations: OrganisationRef[]) =>
  ({ organisations }) as Roadmap

describe("organisationId", () => {
  it.each([
    ["CAVUHB", "cavuhb"],
    ["P&I", "pi"],
    ["National", "national"],
    [" Ynys Môn ", "ynysmon"],
  ])("makes %s the filter id %s", (code, id) => {
    expect(organisationId(code)).toBe(id)
  })
})

describe("organisationDirectory", () => {
  it("lists each organisation once, grouped, built-in ones in their order and the rest by code", () => {
    const directory = organisationDirectory([
      withOrganisations([ref("P&I"), ref("WAST"), ref("ZZZ"), ref("CAVUHB")]),
      withOrganisations([
        { ...ref("cavuhb"), name: { en: "Later copy", cy: "" } },
        ref("Islands", true),
        ref("AAA"),
        ref("National", true),
        ref("ABUHB"),
      ]),
    ])
    expect(directory.map((o) => [o.id, o.group])).toEqual([
      ["national", "all-wales"],
      ["islands", "all-wales"],
      ["abuhb", "health-boards"],
      ["cavuhb", "health-boards"],
      ["wast", "nhs-trusts"],
      ["pi", "other-nhs-wales-bodies"],
      ["aaa", "other-nhs-wales-bodies"],
      ["zzz", "other-nhs-wales-bodies"],
    ])
    expect(directory.find((o) => o.id === "cavuhb")).toMatchObject({
      code: "CAVUHB",
      name: { en: "CAVUHB name", cy: "" },
    })
  })
})
