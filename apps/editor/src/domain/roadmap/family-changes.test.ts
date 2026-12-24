import { describe, expect, it } from "vitest"

import {
  changedFamilyFields,
  checkFamilyInput,
  familyHeld,
  fieldChange,
  planFamilyChange,
  planNewFamily,
  rebasedOn,
  type FamilyEdit,
  type FamilyInput,
  type FamilyInputProblems,
} from "./family-changes"
import type { Family } from "./family"
import type { LocalisedText } from "./localised-text"
import {
  MEDICINES_AND_DIAGNOSTICS,
  SINGLE_RECORD,
  TEST_FAMILIES,
} from "./testing/test-lists"
import { createTestRoadmap } from "./testing/test-roadmap"

const member = (id: string, published = true) =>
  createTestRoadmap(id, id, {
    familyId: SINGLE_RECORD.id,
    family: SINGLE_RECORD.name,
    colour: SINGLE_RECORD.colour,
    published,
  })
const roadmaps = [
  member("a"),
  member("b", false),
  createTestRoadmap("c", "c", { familyId: MEDICINES_AND_DIAGNOSTICS.id }),
]

/** A name in English, and in Welsh if given. */
const named = (en: string, cy = "") => ({ en, cy })
/** Single Record renamed in English alone, its Welsh as it was. */
const renamed = (en: string) => named(en, SINGLE_RECORD.name.cy)

/** IDs handed out in turn. */
function idsOf(...ids: string[]) {
  return () => ids.shift() ?? "exhausted"
}

function edit(
  changes: FamilyEdit["changes"],
  overrides: Partial<FamilyEdit> = {},
): FamilyEdit {
  return { family: SINGLE_RECORD, changes, members: ["a", "b"], ...overrides }
}

describe("checkFamilyInput", () => {
  it("trims the names and the colour, and lower-cases the colour", () => {
    expect(
      checkFamilyInput(
        { name: named("  Screening ", " Sgrinio "), colour: " #00796B " },
        TEST_FAMILIES,
      ),
    ).toEqual({
      input: { name: named("Screening", "Sgrinio"), colour: "#00796b" },
      problems: {},
    })
  })

  it.each([
    ["Single   Screening", "Single Screening"],
    [" Single\tScreening\u00a0", "Single Screening"],
    ["\u3000Sgrinio\u2003\u2003Sengl\r\n", "Sgrinio Sengl"],
  ])(
    "collapses each run of white space in either name %j to one space, as the API does",
    (name, kept) => {
      expect(
        checkFamilyInput(
          { name: named(name, name), colour: "#00796b" },
          TEST_FAMILIES,
        ),
      ).toEqual({
        input: { name: named(kept, kept), colour: "#00796b" },
        problems: {},
      })
    },
  )

  it.each([
    ["", "blank"],
    ["   ", "blank"],
    [" \t\u00a0\u3000\ufeff\n", "blank"],
    ["Can\u200bcer", "invisible-character"],
    ["🦷".repeat(300), null],
    ["🦷".repeat(301), "too-long"],
    ["Single  Record", "taken"],
    ["single\u00a0\tRECORD", "taken"],
    ["single record", "taken"],
    ["Single-Recórd", "taken"],
    [" MEDICINES and diagnostics", null],
    ["Medicines Diagnostics", "taken"],
  ] as const)("finds the English name %j %s", (name, problem) => {
    expect(
      checkFamilyInput({ name: named(name), colour: "#00796b" }, TEST_FAMILIES)
        .problems,
    ).toEqual(problem ? { nameEn: problem } : {})
  })

  it.each([
    ["", null],
    [" \t\u00a0\n", null],
    ["Can\u200bser", "invisible-character"],
    ["🦷".repeat(300), null],
    ["🦷".repeat(301), "too-long"],
    // Another family's: `CHO-141` settles what a Welsh duplicate is.
    ["Cofnod Sengl", null],
  ] as const)("finds the Welsh name %j %s", (name, problem) => {
    expect(
      checkFamilyInput(
        { name: named("Screening", name), colour: "#00796b" },
        TEST_FAMILIES,
      ).problems,
    ).toEqual(problem ? { nameCy: problem } : {})
  })

  it("lets a family keep its own name, in any case or spacing", () => {
    expect(
      checkFamilyInput(
        { name: named("SINGLE  record"), colour: "#12a3c9" },
        TEST_FAMILIES,
        SINGLE_RECORD,
      ).problems,
    ).toEqual({})
  })

  // A name with a character that cannot be seen, stored before the rule (CHO-080 D5); the
  // rule's cases are `list-names.test.ts`'s.
  it.each<[string, string, FamilyInputProblems]>([
    ["left as it is", "Single\u200bRecord", {}],
    ["with outer spaces typed", " Single\u200bRecord ", {}],
    [
      "changed, the character left in",
      "Single\u200bRecords",
      { nameEn: "invisible-character", nameCy: "invisible-character" },
    ],
    ["retyped without it", "Single Records", {}],
  ])(
    "lets a family keep a name it could not be given, in either language, %s",
    (_case, name, problems) => {
      const own = {
        ...SINGLE_RECORD,
        name: named("Single\u200bRecord", "Single\u200bRecord"),
      }

      expect(
        checkFamilyInput(
          { name: named(name, name), colour: "#00796b" },
          [own],
          own,
        ).problems,
      ).toEqual(problems)
    },
  )

  it("checks one language's name without the other's, left as it was", () => {
    const own = {
      ...SINGLE_RECORD,
      // Its English matches another family's, and its Welsh holds a hidden character.
      name: named("medicines diagnostics", "Cof\u200bnod"),
    }
    const families = [own, MEDICINES_AND_DIAGNOSTICS]
    const check = (name: LocalisedText) =>
      checkFamilyInput({ name, colour: own.colour }, families, own).problems

    expect(check(named(own.name.en, "Meddyginiaethau"))).toEqual({})
    expect(check(named("Screening", own.name.cy))).toEqual({})
    expect(check(named("", "a\u200bb"))).toEqual({
      nameEn: "blank",
      nameCy: "invisible-character",
    })
  })

  // The format's cases are `isHexColour`'s (colour.test.ts).
  it("refuses a colour that is not #rrggbb", () => {
    expect(
      checkFamilyInput(
        { name: named("Screening"), colour: "teal" },
        TEST_FAMILIES,
      ).problems,
    ).toEqual({ colour: "invalid" })
  })
})

describe("changedFamilyFields", () => {
  /** A family stored before names were collapsed (CHO-077). */
  const spaced: Family = {
    ...SINGLE_RECORD,
    name: named("Single  Record", "Cofnod  Sengl"),
  }

  /** Its English as typed, beside its Welsh as stored. */
  const spacedWith = (en: string) => named(en, spaced.name.cy)

  it.each<[string, Family, FamilyInput, Partial<FamilyInput>]>([
    [
      "an untouched name stored with inner spaces",
      spaced,
      { name: spacedWith("Single  Record"), colour: spaced.colour },
      {},
    ],
    [
      "only the colour, beside such a name",
      spaced,
      { name: spacedWith("Single  Record"), colour: "#00796B" },
      { colour: "#00796b" },
    ],
    [
      "such a name typed with its outer spaces only",
      spaced,
      { name: spacedWith(" Single  Record\t"), colour: spaced.colour },
      {},
    ],
    [
      "such a name retyped with one space",
      spaced,
      { name: spacedWith("Single Record"), colour: spaced.colour },
      { name: spacedWith("Single Record") },
    ],
    [
      "a name typed with inner spaces that collapses to its own",
      SINGLE_RECORD,
      { name: renamed("Single   Record"), colour: SINGLE_RECORD.colour },
      {},
    ],
    [
      "a new name, collapsed",
      SINGLE_RECORD,
      { name: renamed("Shared  Care Record"), colour: SINGLE_RECORD.colour },
      { name: renamed("Shared Care Record") },
    ],
    [
      "a Welsh name alone, its English as stored",
      spaced,
      {
        name: named("Single  Record", "Cofnod  Unigol"),
        colour: spaced.colour,
      },
      { name: named("Single  Record", "Cofnod Unigol") },
    ],
    [
      "a Welsh name cleared",
      SINGLE_RECORD,
      { name: named("Single Record", " "), colour: SINGLE_RECORD.colour },
      { name: named("Single Record") },
    ],
  ])("changes %s as checked", (_case, base, typed, changed) => {
    const { input } = checkFamilyInput(typed, TEST_FAMILIES, base)

    expect(changedFamilyFields(base, input)).toEqual(changed)
  })
})

describe("planNewFamily", () => {
  it("gives a new family an ID no row holds, and a blank Welsh name whatever was typed", () => {
    expect(
      planNewFamily(
        { name: named("Screening", "Sgrinio"), colour: "#00796b" },
        TEST_FAMILIES,
        new Set([SINGLE_RECORD.id, "takenxxx"]),
        idsOf(SINGLE_RECORD.id, "takenxxx", "newidaaa"),
      ),
    ).toEqual({
      kind: "write",
      family: {
        id: "newidaaa",
        name: named("Screening"),
        colour: "#00796b",
      },
    })
  })

  it("refuses a name another family has, folded", () => {
    expect(
      planNewFamily(
        { name: named("single-record"), colour: "#00796b" },
        TEST_FAMILIES,
      ),
    ).toEqual({ kind: "settled", outcome: { status: "name-taken" } })
  })
})

describe("planFamilyChange", () => {
  const current = { families: TEST_FAMILIES, roadmaps }

  it("renames the family, keeping its colour and Welsh name, with its members", () => {
    expect(
      planFamilyChange(edit({ name: renamed("Shared Care Record") }), current),
    ).toEqual({
      kind: "write",
      family: {
        ...SINGLE_RECORD,
        name: { en: "Shared Care Record", cy: "Cofnod Sengl" },
      },
      members: [roadmaps[0], roadmaps[1]],
    })
  })

  it("takes an unedited field as the family now holds it", () => {
    const recoloured = { ...SINGLE_RECORD, colour: "#ff0000" }
    const plan = planFamilyChange(
      edit({ name: renamed("Shared Care Record") }),
      {
        families: [recoloured, MEDICINES_AND_DIAGNOSTICS],
        roadmaps,
      },
    )
    expect(plan.kind === "write" && plan.family.colour).toBe("#ff0000")
  })

  it("refuses a field a co-lead changed since, showing each side", () => {
    const theirs = {
      ...SINGLE_RECORD,
      name: { en: "Single Records", cy: "" },
      colour: "#ff0000",
    }
    expect(
      planFamilyChange(
        edit({ name: renamed("Shared Care Record"), colour: "#00796b" }),
        { families: [theirs, MEDICINES_AND_DIAGNOSTICS], roadmaps },
      ),
    ).toEqual({
      kind: "settled",
      outcome: {
        status: "refused",
        conflicts: [
          {
            field: "name",
            base: SINGLE_RECORD.name,
            pending: named("Shared Care Record"),
            current: named("Single Records"),
          },
          {
            field: "colour",
            base: "#12a3c9",
            pending: "#00796b",
            current: "#ff0000",
          },
        ],
      },
    })
  })

  it("neither finds a conflict in a Welsh name changed in the spreadsheet, nor writes one (ADR-013)", () => {
    const theirs = { ...SINGLE_RECORD, name: named("Single Record", "Arall") }
    const plan = planFamilyChange(
      edit({ name: named("Shared Care Record", "Fy un i") }),
      { families: [theirs, MEDICINES_AND_DIAGNOSTICS], roadmaps },
    )

    expect(plan.kind === "write" && plan.family.name).toEqual(
      named("Shared Care Record", "Arall"),
    )
  })

  it("is no conflict when a co-lead made the same change", () => {
    const theirs = {
      ...SINGLE_RECORD,
      name: named("Shared Care Record", "Cofnod Unigol"),
    }
    expect(
      planFamilyChange(edit({ name: renamed("Shared Care Record") }), {
        families: [theirs, MEDICINES_AND_DIAGNOSTICS],
        roadmaps,
      }).kind,
    ).toBe("write")
  })

  it.each([
    ["one moved in", [...roadmaps, member("d")], ["a", "b", "d"]],
    ["one moved out", [roadmaps[0], roadmaps[2]], ["a"]],
  ] as const)(
    "gives the members found again when %s",
    (_case, current, ids) => {
      const plan = planFamilyChange(edit({ colour: "#00796b" }), {
        families: TEST_FAMILIES,
        roadmaps: current.flatMap((each) => (each ? [each] : [])),
      })
      expect(
        plan.kind === "settled" &&
          plan.outcome.status === "members-changed" &&
          plan.outcome.members.map(({ id }) => id),
      ).toEqual(ids)
    },
  )

  it("refuses a name another family took since", () => {
    expect(
      planFamilyChange(
        edit({ name: renamed("medicines-diagnostics") }),
        current,
      ),
    ).toEqual({ kind: "settled", outcome: { status: "name-taken" } })
  })

  it("is not found once the family is gone", () => {
    expect(
      planFamilyChange(edit({ name: renamed("Shared Care Record") }), {
        families: [MEDICINES_AND_DIAGNOSTICS],
        roadmaps,
      }),
    ).toEqual({ kind: "settled", outcome: { status: "family-not-found" } })
  })
})

describe("familyHeld", () => {
  it("holds a family listed with its name and colour", () => {
    expect(familyHeld(SINGLE_RECORD, TEST_FAMILIES)).toBe(true)
    expect(
      familyHeld({ ...SINGLE_RECORD, colour: "#000000" }, TEST_FAMILIES),
    ).toBe(false)
    expect(familyHeld(SINGLE_RECORD, null)).toBe(false)
  })
})

describe("a name's conflict, as the API finds it (STY-243 D9, STY-248 D9)", () => {
  it.each<[string, LocalisedText, LocalisedText, LocalisedText]>([
    [
      "their Welsh, with this change's English",
      renamed("Shared Care"),
      named("Single Record", "Cofnod Unigol"),
      named("Shared Care", "Cofnod Unigol"),
    ],
    [
      "their English, with this change's Welsh",
      named("Single Record", "Cofnod Unigol"),
      renamed("Shared Care"),
      named("Shared Care", "Cofnod Unigol"),
    ],
    [
      "neither of theirs, once both are changed here",
      named("Shared Care", ""),
      named("One Record", "Un Cofnod"),
      named("Shared Care", ""),
    ],
  ])("keeps %s", (_case, sent, current, pending) => {
    const conflict = fieldChange(edit({ name: sent }), {
      field: "name",
      current,
    })
    if (conflict === null) throw new Error("No conflict")

    expect(conflict).toEqual({
      field: "name",
      base: SINGLE_RECORD.name,
      pending,
      current,
    })
    // Decided against both languages, or the API would refuse it again.
    expect(rebasedOn(SINGLE_RECORD, conflict).name).toEqual(current)
  })
})
