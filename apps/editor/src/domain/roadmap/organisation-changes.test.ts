import { describe, expect, it } from "vitest"

import type { LocalisedText } from "./localised-text"
import type { Organisation } from "./organisation"
import {
  abbreviationField,
  checkOrganisationInput,
  organisationOf,
  shortNameListed,
  type OrganisationInput,
  type OrganisationInputProblems,
} from "./organisation-changes"

// What `checkListName` does to one name is its own test's.

const text = (en: string, cy = ""): LocalisedText => ({ en, cy })

const DENTAL: OrganisationInput = {
  name: text("Welsh Dental Committee"),
  shortName: text("Dental"),
  abbreviation: text(""),
  national: false,
}

const listed = (over: Partial<Organisation>): Organisation => ({
  id: "listed",
  name: text("Listed Trust"),
  shortName: text("Listed"),
  abbreviation: null,
  national: false,
  ...over,
})

const problemsOf = (
  over: Partial<OrganisationInput>,
  organisations: readonly Organisation[] = [],
) => checkOrganisationInput({ ...DENTAL, ...over }, organisations).problems

describe("checkOrganisationInput (STY-246 S1, D14)", () => {
  it("collapses the white space in all six texts, as the API does", () => {
    const spaced = text(" A \t b\u00a0", "\u3000C  d ")

    expect(
      checkOrganisationInput(
        {
          name: spaced,
          shortName: spaced,
          abbreviation: spaced,
          national: true,
        },
        [],
      ),
    ).toEqual({
      input: {
        name: text("A b", "C d"),
        shortName: text("A b", "C d"),
        abbreviation: text("A b", "C d"),
        national: true,
      },
      problems: {},
    })
  })

  it.each<[string, Partial<OrganisationInput>, OrganisationInputProblems]>([
    [
      "a blank full or short name",
      { name: text(" ", "Pwyllgor"), shortName: text("") },
      { nameEn: "blank", shortNameEn: "blank" },
    ],
    [
      "a hidden character in any text",
      {
        name: text("De\u200bntal", "De\u200bintyddol"),
        shortName: text("De\u200bntal", "De\u200bintyddol"),
        abbreviation: text("D\u200bC", "P\u200bD"),
      },
      {
        nameEn: "invisible-character",
        nameCy: "invisible-character",
        shortNameEn: "invisible-character",
        shortNameCy: "invisible-character",
        abbreviationEn: "invisible-character",
        abbreviationCy: "invisible-character",
      },
    ],
    [
      "a Welsh abbreviation alone",
      { abbreviation: text(" ", "PD") },
      {
        abbreviationEn: "needs-english",
      },
    ],
  ])("finds %s", (_what, over, problems) => {
    expect(problemsOf(over)).toEqual(problems)
  })

  it.each([
    ["name", "nameEn", "nameCy", 300],
    ["shortName", "shortNameEn", "shortNameCy", 100],
    ["abbreviation", "abbreviationEn", "abbreviationCy", 32],
  ] as const)(
    "bounds the %s in each language, as the API does",
    (field, en, cy, max) => {
      const over = (length: number) =>
        problemsOf({ [field]: text("a".repeat(length), "b".repeat(length)) })

      expect(over(max)).toEqual({})
      expect(over(max + 1)).toEqual({ [en]: "too-long", [cy]: "too-long" })
    },
  )

  it("finds an English full name in use, but lets a short name be shared", () => {
    expect(
      problemsOf({ name: text("LISTED trust"), shortName: text("Listed") }, [
        listed({}),
      ]),
    ).toEqual({ nameEn: "taken" })
  })

  it.each<[string, LocalisedText, LocalisedText, OrganisationInputProblems]>([
    [
      "the same whatever its case and spacing",
      text("p  i"),
      text("P I"),
      { abbreviationEn: "taken" },
    ],
    ["one that differs only in punctuation", text("P&I"), text("PI"), {}],
    [
      "the same Welsh alone",
      text("DC", "pd"),
      text("PDC", "PD"),
      { abbreviationCy: "taken" },
    ],
    [
      "a Welsh one that shows as the other's English, for want of its Welsh",
      text("DC", "PDC"),
      text("PDC"),
      { abbreviationCy: "taken" },
    ],
    [
      "one without Welsh, whose English shows as the other's Welsh",
      text("PD"),
      text("DC", "PD"),
      { abbreviationEn: "taken" },
    ],
    [
      "the same in both languages",
      text("DC", "PD"),
      text("DC", "PD"),
      { abbreviationEn: "taken", abbreviationCy: "taken" },
    ],
    [
      "one language's in the other, which no one sees side by side",
      text("PD", "DC"),
      text("DC", "PD"),
      {},
    ],
  ])(
    "compares abbreviations as each language shows them: %s",
    (_what, abbreviation, other, problems) => {
      expect(
        problemsOf({ abbreviation }, [
          listed({}),
          listed({ id: "other", abbreviation: other }),
        ]),
      ).toEqual(problems)
    },
  )
})

describe("abbreviationField", () => {
  it.each([
    ["en", text("DC", "PD"), "abbreviationEn"],
    ["cy", text("DC", "PD"), "abbreviationCy"],
    // The Welsh screens show the English, so that is what to change.
    ["cy", text("DC"), "abbreviationEn"],
  ] as const)("in %s for %j is %s", (language, abbreviation, field) => {
    expect(abbreviationField(language, abbreviation)).toBe(field)
  })
})

describe("shortNameListed (STY-246 D13)", () => {
  const LISTED = [listed({ shortName: text("Mid Wales", "Canolbarth Cymru") })]

  it.each([
    [text(" mid  WALES"), true],
    [text("Powys", "Canolbarth Cymru"), true],
    [text("Canolbarth Cymru"), true],
    // Welsh of white space alone is none, so the English shows in its place.
    [text("Canolbarth Cymru", "  "), true],
    [text("Mid Wales Trust"), false],
    [text(" "), false],
  ])("of %j is %s", (shortName, shared) => {
    expect(shortNameListed({ ...DENTAL, shortName }, LISTED)).toBe(shared)
  })

  it("leaves out the organisation itself, listed once it is saved", () => {
    const saved = organisationOf("dental", DENTAL)

    expect(shortNameListed(DENTAL, [saved])).toBe(false)
    expect(
      shortNameListed(DENTAL, [saved, listed({ shortName: text("Dental") })]),
    ).toBe(true)
  })
})

describe("organisationOf", () => {
  it("holds a blank abbreviation as none", () => {
    expect(organisationOf("dental", DENTAL)).toEqual({
      ...DENTAL,
      id: "dental",
      abbreviation: null,
    })
    const abbreviation = text("WDC")
    expect(
      organisationOf("dental", { ...DENTAL, abbreviation }).abbreviation,
    ).toEqual(abbreviation)
  })
})
