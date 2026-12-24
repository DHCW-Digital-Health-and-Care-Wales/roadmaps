import { describe, expect, it } from "vitest"

import {
  checkListName,
  englishNameTaken,
  nameOver,
  takenProblem,
  type ListNameProblems,
} from "./list-entry-name"

const named = (en: string, cy = "") => ({ en, cy })
const nothingTaken = () => null

describe("checkListName", () => {
  it.each([
    [" Single\tScreening\u00a0", "Single Screening"],
    ["\u3000Sgrinio\u2003\u2003Sengl\r\n", "Sgrinio Sengl"],
  ])(
    "collapses each run of white space in either name %j to one space, as the API does",
    (typed, kept) => {
      expect(
        checkListName(named(typed, typed), undefined, nothingTaken),
      ).toEqual({ name: named(kept, kept), problems: {} })
    },
  )

  it.each<[string, ListNameProblems["en"], ListNameProblems["cy"]]>([
    [" \t\u00a0\u3000\ufeff\n", "blank", undefined],
    ["Can\u200bser", "invisible-character", "invisible-character"],
    // A code point each, though two UTF-16 units.
    ["🦷".repeat(300), undefined, undefined],
    ["🦷".repeat(301), "too-long", "too-long"],
  ])("finds the name %j, in English %s and in Welsh %s", (name, en, cy) => {
    const { problems } = checkListName(
      named(name, name),
      undefined,
      nothingTaken,
    )

    expect(problems).toEqual({ ...(en && { en }), ...(cy && { cy }) })
  })

  it("finds an English name taken, and leaves Welsh ones to the API", () => {
    expect(
      checkListName(named("Mon", "Môn"), undefined, () => "taken").problems,
    ).toEqual({ en: "taken" })
  })

  // Stored before the rules (CHO-077, CHO-080 D5).
  it("keeps a language left as it was exactly as stored, though it could not be given now", () => {
    const stored = named("Den\u200btal  care", "Gofal\u200b  dannedd")

    expect(
      checkListName(
        named(` ${stored.en} `, "Deintyddol"),
        stored,
        () => "taken",
      ),
    ).toEqual({ name: named(stored.en, "Deintyddol"), problems: {} })
    expect(
      checkListName(named("Dental", stored.cy), stored, nothingTaken),
    ).toEqual({ name: named("Dental", stored.cy), problems: {} })
  })

  it("checks a stored name again once it is changed", () => {
    const stored = named("Den\u200btal", "Dein\u200btyddol")

    expect(
      checkListName(
        named("Den\u200btals", "Dein\u200btyddolion"),
        stored,
        nothingTaken,
      ).problems,
    ).toEqual({ en: "invisible-character", cy: "invisible-character" })
  })
})

const RETIRED_AT = "2026-12-01T09:00:00Z"

describe("takenProblem (STY-276)", () => {
  const active = { retiredAt: null }
  const retired = { retiredAt: RETIRED_AT }

  it.each([
    ["nothing", [], null],
    ["an active entry", [active], "taken"],
    ["a retired one alone", [retired], "taken-by-retired"],
    // Reinstating the retired one would still leave the active one's.
    ["one of each", [retired, active], "taken"],
  ])("held by %s, it is %s", (_what, holders, problem) => {
    expect(takenProblem(holders)).toBe(problem)
  })
})

describe("englishNameTaken (STY-245 D11)", () => {
  const LISTED = [
    { id: "mon", name: named("Mon", "Môn"), retiredAt: null },
    { id: "apps", name: named(" Apps - Data "), retiredAt: RETIRED_AT },
  ]

  it.each([
    ["MON", "taken"],
    ["apps  -  data", "taken-by-retired"],
    // As the API tells names apart: it folds neither accents nor punctuation.
    ["Môn", null],
    ["Apps & Data", null],
  ])("finds %j %s", (en, problem) => {
    expect(englishNameTaken(en, LISTED)).toBe(problem)
  })

  it("leaves out the entry's own", () => {
    expect(englishNameTaken("MON", LISTED, "mon")).toBeNull()
  })
})

describe("nameOver (STY-248 D9)", () => {
  const base = named("Mon", "Môn")
  const current = named("Their Mon", "Eu Môn")

  it.each([
    ["English", named("Anglesey", "Môn"), named("Anglesey", "Eu Môn")],
    ["Welsh, cleared,", named("Mon"), named("Their Mon")],
    ["name in both", named("Mine", "Fy un"), named("Mine", "Fy un")],
  ])(
    "keeps the %s sent, and theirs in a language left alone",
    (_what, sent, kept) => {
      expect(nameOver(current, { base, sent })).toEqual(kept)
    },
  )
})
