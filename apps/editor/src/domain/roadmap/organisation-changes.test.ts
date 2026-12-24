import { describe, expect, it } from "vitest"

import type { LocalisedText } from "./localised-text"
import type { Organisation } from "./organisation"
import {
  abbreviationField,
  changedTexts,
  changesOrganisation,
  checkOrganisationInput,
  organisationConflict,
  organisationInputOf,
  organisationOf,
  organisationRebasedOn,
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
  retiredAt: null,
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

describe("What a retired organisation alone holds (STY-276 S2, S5)", () => {
  const retiredAt = "2026-12-01T09:00:00Z"
  const retired = listed({
    id: "retired",
    name: text("Old Trust"),
    abbreviation: text("OT", "HY"),
    retiredAt,
  })

  it.each<[string, Partial<OrganisationInput>, OrganisationInputProblems]>([
    [
      "its full name",
      { name: text("old  TRUST") },
      { nameEn: "taken-by-retired" },
    ],
    [
      "its abbreviation in each language",
      { abbreviation: text("ot", "hy") },
      {
        abbreviationEn: "taken-by-retired",
        abbreviationCy: "taken-by-retired",
      },
    ],
    [
      "its Welsh abbreviation, as English with no Welsh of its own",
      { abbreviation: text("HY") },
      { abbreviationEn: "taken-by-retired" },
    ],
    [
      "one text of its own, and one of an active organisation's",
      { name: text("Old Trust"), abbreviation: text("ACT") },
      { nameEn: "taken-by-retired", abbreviationEn: "taken" },
    ],
  ])("is told apart in %s", (_what, over, problems) => {
    const active = listed({ abbreviation: text("ACT") })

    expect(problemsOf(over, [retired, active])).toEqual(problems)
  })

  it("isn't enough to reinstate where an active one shows the same abbreviation in the other language", () => {
    // With no Welsh, "HY" is the retired one's in English and the active one's in Welsh.
    const english = listed({ ...retired, abbreviation: text("HY", "OT") })
    const active = listed({ abbreviation: text("ACT", "HY") })

    expect(problemsOf({ abbreviation: text("HY") }, [english, active])).toEqual(
      { abbreviationEn: "taken" },
    )
  })

  it("isn't compared with what a change leaves as it was", () => {
    const own = listed({ id: "own", abbreviation: text("OT", "NEW") })

    expect(
      checkOrganisationInput(
        { ...organisationInputOf(own), abbreviation: text("OT", "HY") },
        [own, retired],
        own,
      ).problems,
    ).toEqual({ abbreviationCy: "taken-by-retired" })
  })
})

describe("checkOrganisationInput of an organisation being changed (STY-275 S2)", () => {
  // Every half as no new one may be: uncollapsed, hidden or too long.
  const OLD = listed({
    id: "old",
    name: text("Old  Trust", "Hen\u200b"),
    shortName: text("Old\u200b", "H".repeat(101)),
    abbreviation: text("O  T", "Y\u200bH"),
  })
  const typedOver = (over: Partial<OrganisationInput>) => ({
    ...organisationInputOf(OLD),
    ...over,
  })

  it.each<[string, Partial<OrganisationInput>]>([
    ["nothing", {}],
    ["the English name", { name: text("New", "Hen\u200b") }],
    ["the Welsh name", { name: text("Old  Trust", "Newydd") }],
    ["the English short name", { shortName: text("New", "H".repeat(101)) }],
    ["the Welsh short name", { shortName: text("Old\u200b", "Newydd") }],
    ["the English abbreviation", { abbreviation: text("NT", "Y\u200bH") }],
    ["the Welsh abbreviation", { abbreviation: text("O  T", "YN") }],
    ["whether it is national", { national: true }],
  ])(
    "changing %s, leaves every other half exactly as stored",
    (_what, over) => {
      const typed = typedOver(over)

      expect(checkOrganisationInput(typed, [OLD], OLD)).toEqual({
        input: typed,
        problems: {},
      })
    },
  )

  it("still checks what it changes, among the others listed", () => {
    const twin = listed({ id: "twin", abbreviation: text("TW") })

    expect(
      checkOrganisationInput(
        typedOver({
          name: text("listed TRUST", "Hen\u200b"),
          shortName: text(""),
          abbreviation: text("tw", "Y\u200bH"),
        }),
        [OLD, twin],
        OLD,
      ).problems,
    ).toEqual({
      nameEn: "taken",
      shortNameEn: "blank",
      abbreviationEn: "taken",
    })
  })

  it.each<
    [string, LocalisedText | null, LocalisedText, OrganisationInputProblems]
  >([
    ["recased, its own is not in use", text("OT"), text("ot"), {}],
    [
      "left as it was, one another shows too is not compared again",
      text("DC", "PD"),
      text("DC", "PD"),
      {},
    ],
    [
      "with new English, its own Welsh is not compared again",
      text("OT", "PD"),
      text("NT", "PD"),
      {},
    ],
    [
      "with new English and no Welsh, what Welsh screens show is",
      text("OT"),
      text("PD"),
      { abbreviationEn: "taken" },
    ],
    [
      "with its Welsh cleared, what Welsh screens show is",
      text("PD", "OT"),
      text("PD"),
      { abbreviationEn: "taken" },
    ],
    [
      "given where there was none, it is compared",
      null,
      text("DC", "OT"),
      { abbreviationEn: "taken" },
    ],
    [
      "with its Welsh cleared, its stored English is compared as it is",
      text("P  D", "YH"),
      text("P  D"),
      {},
    ],
    ["cleared in both languages, it is none", text("OT", "YH"), text(""), {}],
    [
      "cleared in English alone, it needs its English",
      text("OT", "YH"),
      text("", "YH"),
      { abbreviationEn: "needs-english" },
    ],
  ])("compares an abbreviation as shown: %s", (_what, own, typed, problems) => {
    const organisation = listed({ id: "own", abbreviation: own })
    const other = listed({
      id: "other",
      name: text("Other"),
      abbreviation: text("DC", "PD"),
    })
    const spaced = listed({
      id: "spaced",
      name: text("Spaced"),
      abbreviation: text("SP", "P D"),
    })

    expect(
      checkOrganisationInput(
        { ...organisationInputOf(organisation), abbreviation: typed },
        [organisation, other, spaced],
        organisation,
      ).problems,
    ).toEqual(problems)
  })
})

describe("an organisation's change (STY-275 S2)", () => {
  const OWN = listed({ abbreviation: text("LT", "YR") })

  it.each<[string, Partial<OrganisationInput>, string[], boolean]>([
    ["nothing", {}, [], false],
    ["the national flag alone", { national: true }, [], true],
    [
      "its Welsh in each text",
      {
        abbreviation: text("LT", ""),
        shortName: text("Listed", "Rhestr"),
        name: text("Listed Trust", "Ymddiriedolaeth"),
      },
      ["name", "shortName", "abbreviation"],
      true,
    ],
  ])("of %s", (_what, over, texts, changes) => {
    const edit = {
      organisation: OWN,
      input: { ...organisationInputOf(OWN), ...over },
    }

    expect(changedTexts(edit)).toEqual(texts)
    expect(changesOrganisation(edit)).toBe(changes)
  })

  it.each<
    [
      string,
      {
        base: LocalisedText | null
        sent: LocalisedText
        current: LocalisedText
        pending: LocalisedText
      },
    ]
  >([
    [
      "the one language it changes, over theirs",
      {
        base: text("LT", "YR"),
        sent: text("LT", "YRh"),
        current: text("LTW", "YRC"),
        pending: text("LTW", "YRh"),
      },
    ],
    [
      "all of it where theirs was cleared, never a Welsh one alone",
      {
        base: text("LT", "YR"),
        sent: text("LT", "YRh"),
        current: text(""),
        pending: text("LT", "YRh"),
      },
    ],
    [
      "none where it was cleared, never their Welsh alone",
      {
        base: text("LT"),
        sent: text(""),
        current: text("LTW", "YRC"),
        pending: text(""),
      },
    ],
    [
      "all of it where there was none, never with their Welsh",
      {
        base: null,
        sent: text("LT"),
        current: text("LTW", "YRC"),
        pending: text("LT"),
      },
    ],
  ])(
    "in conflict over an abbreviation, keeps %s",
    (_what, { base, sent, current, pending }) => {
      const organisation = listed({ abbreviation: base })

      expect(
        organisationConflict(
          {
            organisation,
            input: { ...organisationInputOf(organisation), abbreviation: sent },
          },
          "abbreviation",
          current,
        ),
      ).toEqual({ field: "abbreviation", pending, current })
    },
  )

  it("is decided against what is held now, no abbreviation as none", () => {
    const conflict = { pending: text("Mine"), current: text("Theirs", "Eu") }

    expect(
      organisationRebasedOn(OWN, { field: "shortName", ...conflict }),
    ).toEqual({ ...OWN, shortName: conflict.current })
    expect(
      organisationRebasedOn(OWN, {
        field: "abbreviation",
        pending: text("LT"),
        current: text(""),
      }),
    ).toEqual({ ...OWN, abbreviation: null })
  })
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

  it("leaves out a retired one, which no new item can have (STY-271 S1)", () => {
    const retiredAt = "2026-12-01T09:00:00Z"

    expect(
      shortNameListed(DENTAL, [
        listed({ shortName: text("Dental"), retiredAt }),
      ]),
    ).toBe(false)
  })

  it("finds one stored before white space was collapsed", () => {
    const shortName = text("Mid  Wales")

    expect(
      shortNameListed({ ...DENTAL, shortName }, [listed({ shortName })]),
    ).toBe(true)
  })

  it("leaves out the organisation itself, listed once it is saved", () => {
    const saved = organisationOf("dental", DENTAL)

    expect(shortNameListed(DENTAL, [saved])).toBe(false)
    expect(
      shortNameListed(DENTAL, [saved, listed({ shortName: text("Dental") })]),
    ).toBe(true)
  })

  it("leaves out the organisation being changed by its id, whatever its name becomes", () => {
    const own = organisationOf("dental", DENTAL)
    const renamed = { ...DENTAL, name: text("Dental Wales") }
    const twin = listed({
      name: text("Dental Wales"),
      shortName: DENTAL.shortName,
    })

    expect(shortNameListed(renamed, [own], own.id)).toBe(false)
    // Its new name is another's, which is refused, but the short name is still shared.
    expect(shortNameListed(renamed, [own, twin], own.id)).toBe(true)
  })
})

describe("organisationOf", () => {
  it("holds a blank abbreviation as none", () => {
    expect(organisationOf("dental", DENTAL)).toEqual({
      ...DENTAL,
      id: "dental",
      abbreviation: null,
      retiredAt: null,
    })
    const abbreviation = text("WDC")
    expect(
      organisationOf("dental", { ...DENTAL, abbreviation }).abbreviation,
    ).toEqual(abbreviation)
  })
})
