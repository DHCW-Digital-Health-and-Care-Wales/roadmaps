import { describe, expect, it } from "vitest"

import {
  changedFamilyFields,
  checkFamilyInput,
  familyHeld,
  fieldChange,
  planFamilyChange,
  planNewFamily,
  rebasedOn,
  settleLostFamilyChange,
  settleLostNewFamily,
  type FamilyEdit,
  type FamilyInput,
  type FamilyInputProblems,
} from "./family-changes"
import type { Family } from "./family"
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
  it("trims the name and the colour, and lower-cases the colour", () => {
    expect(
      checkFamilyInput(
        { name: "  Screening ", colour: " #00796B " },
        TEST_FAMILIES,
      ),
    ).toEqual({
      input: { name: "Screening", colour: "#00796b" },
      problems: {},
    })
  })

  it.each([
    ["Single   Screening", "Single Screening"],
    [" Single\tScreening\u00a0", "Single Screening"],
    ["\u3000Sgrinio\u2003\u2003Sengl\r\n", "Sgrinio Sengl"],
  ])(
    "collapses each run of white space in the name %j to one space, as the API does",
    (name, kept) => {
      expect(
        checkFamilyInput({ name, colour: "#00796b" }, TEST_FAMILIES),
      ).toEqual({ input: { name: kept, colour: "#00796b" }, problems: {} })
    },
  )

  it.each([
    ["", "blank"],
    ["   ", "blank"],
    [" \t\u00a0\u3000\ufeff\n", "blank"],
    ["Can\u200bcer", "invisible-character"],
    ["Single  Record", "taken"],
    ["single\u00a0\tRECORD", "taken"],
    ["single record", "taken"],
    ["Single-Recórd", "taken"],
    [" MEDICINES and diagnostics", null],
    ["Medicines Diagnostics", "taken"],
  ] as const)("finds the name %j %s", (name, problem) => {
    expect(
      checkFamilyInput({ name, colour: "#00796b" }, TEST_FAMILIES).problems
        .name,
    ).toBe(problem ?? undefined)
  })

  it("lets a family keep its own name, in any case or spacing", () => {
    expect(
      checkFamilyInput(
        { name: "SINGLE  record", colour: "#12a3c9" },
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
      { name: "invisible-character" },
    ],
    ["retyped without it", "Single Records", {}],
  ])(
    "lets a family keep a name it could not be given, %s",
    (_case, name, problems) => {
      const own = {
        ...SINGLE_RECORD,
        name: { en: "Single\u200bRecord", cy: "" },
      }

      expect(
        checkFamilyInput({ name, colour: "#00796b" }, [own], own).problems,
      ).toEqual(problems)
    },
  )

  // The format's cases are `isHexColour`'s (colour.test.ts).
  it("refuses a colour that is not #rrggbb", () => {
    expect(
      checkFamilyInput({ name: "Screening", colour: "teal" }, TEST_FAMILIES)
        .problems,
    ).toEqual({ colour: "invalid" })
  })
})

describe("changedFamilyFields", () => {
  /** A family stored before names were collapsed (CHO-077). */
  const spaced: Family = {
    ...SINGLE_RECORD,
    name: { en: "Single  Record", cy: "Cofnod Sengl" },
  }

  it.each<[string, Family, FamilyInput, Partial<FamilyInput>]>([
    [
      "an untouched name stored with inner spaces",
      spaced,
      { name: "Single  Record", colour: spaced.colour },
      {},
    ],
    [
      "only the colour, beside such a name",
      spaced,
      { name: "Single  Record", colour: "#00796B" },
      { colour: "#00796b" },
    ],
    [
      "such a name typed with its outer spaces only",
      spaced,
      { name: " Single  Record\t", colour: spaced.colour },
      {},
    ],
    [
      "such a name retyped with one space",
      spaced,
      { name: "Single Record", colour: spaced.colour },
      { name: "Single Record" },
    ],
    [
      "a name typed with inner spaces that collapses to its own",
      SINGLE_RECORD,
      { name: "Single   Record", colour: SINGLE_RECORD.colour },
      {},
    ],
    [
      "a new name, collapsed",
      SINGLE_RECORD,
      { name: "Shared  Care Record", colour: SINGLE_RECORD.colour },
      { name: "Shared Care Record" },
    ],
  ])("changes %s as checked", (_case, base, typed, changed) => {
    const { input } = checkFamilyInput(typed, TEST_FAMILIES, base)

    expect(changedFamilyFields(base, typed, input)).toEqual(changed)
  })
})

describe("planNewFamily", () => {
  it("gives a new family an ID no row holds, and a blank Welsh name", () => {
    expect(
      planNewFamily(
        { name: "Screening", colour: "#00796b" },
        TEST_FAMILIES,
        new Set([SINGLE_RECORD.id, "takenxxx"]),
        idsOf(SINGLE_RECORD.id, "takenxxx", "newidaaa"),
      ),
    ).toEqual({
      kind: "write",
      family: {
        id: "newidaaa",
        name: { en: "Screening", cy: "" },
        colour: "#00796b",
      },
    })
  })

  it("refuses a name another family has, folded", () => {
    expect(
      planNewFamily(
        { name: "single-record", colour: "#00796b" },
        TEST_FAMILIES,
      ),
    ).toEqual({ kind: "settled", outcome: { status: "name-taken" } })
  })
})

describe("planFamilyChange", () => {
  const current = { families: TEST_FAMILIES, roadmaps }

  it("renames the family, keeping its colour and Welsh name, with its members", () => {
    expect(
      planFamilyChange(edit({ name: "Shared Care Record" }), current),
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
    const plan = planFamilyChange(edit({ name: "Shared Care Record" }), {
      families: [recoloured, MEDICINES_AND_DIAGNOSTICS],
      roadmaps,
    })
    expect(plan.kind === "write" && plan.family.colour).toBe("#ff0000")
  })

  it("refuses a field a co-lead changed since, showing each side", () => {
    const renamed = {
      ...SINGLE_RECORD,
      name: { en: "Single Records", cy: "" },
      colour: "#ff0000",
    }
    expect(
      planFamilyChange(
        edit({ name: "Shared Care Record", colour: "#00796b" }),
        { families: [renamed, MEDICINES_AND_DIAGNOSTICS], roadmaps },
      ),
    ).toEqual({
      kind: "settled",
      outcome: {
        status: "refused",
        conflicts: [
          {
            field: "name",
            base: "Single Record",
            pending: "Shared Care Record",
            current: "Single Records",
            currentCy: "",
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

  it("is no conflict when a co-lead made the same change", () => {
    const renamed = {
      ...SINGLE_RECORD,
      name: { en: "Shared Care Record", cy: "" },
    }
    expect(
      planFamilyChange(edit({ name: "Shared Care Record" }), {
        families: [renamed, MEDICINES_AND_DIAGNOSTICS],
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
      planFamilyChange(edit({ name: "medicines-diagnostics" }), current),
    ).toEqual({ kind: "settled", outcome: { status: "name-taken" } })
  })

  it("is not found once the family is gone", () => {
    expect(
      planFamilyChange(edit({ name: "Shared Care Record" }), {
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

describe("settleLostNewFamily (STY-134 S2, D4)", () => {
  const NEW_ID = "0193a7c2-0000-7000-8000-000000000001"
  const added = {
    id: NEW_ID,
    name: { en: "Shared Care", cy: "" },
    colour: "#00796b",
  }

  it("is saved, as listed, when the families read again hold its id", () => {
    expect(
      settleLostNewFamily(NEW_ID, "Shared Care", [...TEST_FAMILIES, added]),
    ).toEqual({ status: "saved", family: added })
  })

  it.each([
    ["in another case", "single record"],
    ["with spaces around it", "  Single Record "],
  ])(
    "is name-taken when another family has its name %s, as the API folds names",
    (_case, name) => {
      expect(settleLostNewFamily(NEW_ID, name, TEST_FAMILIES)).toEqual({
        status: "name-taken",
      })
    },
  )

  it("is unsettled when a name differs from another's only as nameKey folds it, as the API tells them apart", () => {
    expect(
      settleLostNewFamily(NEW_ID, "Single-Record", TEST_FAMILIES),
    ).toBeNull()
  })

  it("is unsettled when neither its id nor its name is listed", () => {
    expect(settleLostNewFamily(NEW_ID, "Shared Care", TEST_FAMILIES)).toBeNull()
  })
})

describe("settleLostFamilyChange (STY-134 S2, D4)", () => {
  const listedAs = (family: Partial<typeof SINGLE_RECORD>) => [
    { ...SINGLE_RECORD, ...family },
    MEDICINES_AND_DIAGNOSTICS,
  ]

  it("is family-not-found once the family is not listed", () => {
    expect(
      settleLostFamilyChange(edit({ name: "Shared Care" }), [
        MEDICINES_AND_DIAGNOSTICS,
      ]),
    ).toEqual({ status: "family-not-found" })
  })

  it.each([
    [
      "its name",
      { name: "Shared Care" },
      { name: { en: "Shared Care", cy: "Cofnod Sengl" } },
    ],
    ["its colour", { colour: "#00796b" }, { colour: "#00796b" }],
    [
      "both",
      { name: "Shared Care", colour: "#00796b" },
      { name: { en: "Shared Care", cy: "Cofnod Sengl" }, colour: "#00796b" },
    ],
  ] as const)(
    "is saved, as listed, when %s changed is listed as pending",
    (_case, changes, listed) => {
      const families = listedAs(listed)
      expect(settleLostFamilyChange(edit(changes), families)).toEqual({
        status: "saved",
        family: families[0],
      })
    },
  )

  it("is refused with each field listed as neither its base nor pending", () => {
    expect(
      settleLostFamilyChange(
        edit({ name: "Shared Care", colour: "#00796b" }),
        listedAs({
          name: { en: "Care Record", cy: "Cofnod Gofal" },
          colour: "#00796b",
        }),
      ),
    ).toEqual({
      status: "refused",
      conflicts: [
        {
          field: "name",
          base: "Single Record",
          pending: "Shared Care",
          current: "Care Record",
          currentCy: "Cofnod Gofal",
        },
      ],
    })
  })

  it.each([
    ["pending", "Shared Care"],
    ["its base", "Single Record"],
  ])(
    "is refused when the name's Welsh changed since, its English listed as %s (STY-273)",
    (_case, en) => {
      expect(
        settleLostFamilyChange(
          edit({ name: "Shared Care" }),
          listedAs({ name: { en, cy: "Cofnod Unigol" } }),
        ),
      ).toEqual({
        status: "refused",
        conflicts: [
          {
            field: "name",
            base: "Single Record",
            pending: "Shared Care",
            current: en,
            currentCy: "Cofnod Unigol",
          },
        ],
      })
    },
  )

  it("is saved when a recoloured family's Welsh name alone changed since (STY-273)", () => {
    const families = listedAs({
      name: { en: "Single Record", cy: "Cofnod Unigol" },
      colour: "#00796b",
    })
    expect(
      settleLostFamilyChange(edit({ colour: "#00796b" }), families),
    ).toEqual({ status: "saved", family: families[0] })
  })

  it("is name-taken when another family has the new name, as the API folds names", () => {
    expect(
      settleLostFamilyChange(
        edit({ name: " medicines & diagnostics " }),
        TEST_FAMILIES,
      ),
    ).toEqual({ status: "name-taken" })
  })

  it.each([
    ["still listed as its base", { name: "Shared Care" }],
    [
      "a name nameKey alone folds to another's",
      { name: "Medicines Diagnostics" },
    ],
  ])("is unsettled when the change is %s", (_case, changes) => {
    expect(settleLostFamilyChange(edit(changes), TEST_FAMILIES)).toBeNull()
  })
})

describe("rebasedOn", () => {
  it("takes a name in conflict in both its languages, though only its Welsh changed (STY-273)", () => {
    const welshChanged = fieldChange(edit({ name: "Shared Care" }), {
      field: "name",
      current: { en: "Single Record", cy: "Cofnod Unigol" },
    })

    expect(welshChanged && rebasedOn(SINGLE_RECORD, welshChanged)).toEqual({
      ...SINGLE_RECORD,
      name: { en: "Single Record", cy: "Cofnod Unigol" },
    })
  })
})
