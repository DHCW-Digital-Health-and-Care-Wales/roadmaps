import { describe, expect, it } from "vitest"

import {
  checkListName,
  englishNameListed,
  nameOver,
  type ListNameProblems,
} from "./list-entry-name"

const named = (en: string, cy = "") => ({ en, cy })
const nothingTaken = () => false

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
      checkListName(named("Mon", "Môn"), undefined, () => true).problems,
    ).toEqual({ en: "taken" })
  })

  // Stored before the rules (CHO-077, CHO-080 D5).
  it("keeps a language left as it was exactly as stored, though it could not be given now", () => {
    const stored = named("Den\u200btal  care", "Gofal\u200b  dannedd")

    expect(
      checkListName(named(` ${stored.en} `, "Deintyddol"), stored, () => true),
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

describe("englishNameListed (STY-245 D11)", () => {
  const LISTED = [
    { id: "mon", name: named("Mon", "Môn") },
    { id: "apps", name: named(" Apps - Data ") },
  ]

  it.each([
    ["MON", true],
    ["apps  -  data", true],
    // As the API tells names apart: it folds neither accents nor punctuation.
    ["Môn", false],
    ["Apps & Data", false],
  ])("finds %j listed: %s", (en, listed) => {
    expect(englishNameListed(en, LISTED)).toBe(listed)
  })

  it("leaves out the entry's own", () => {
    expect(englishNameListed("MON", LISTED, "mon")).toBe(false)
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
