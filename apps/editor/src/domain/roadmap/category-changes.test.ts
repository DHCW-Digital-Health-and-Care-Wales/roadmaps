import { describe, expect, it } from "vitest"

import type { Category } from "./category"
import {
  categoryConflict,
  changesCategory,
  checkCategoryName,
} from "./category-changes"

const MON: Category = { id: "mon", name: { en: "Mon", cy: "Môn" } }
const APPS: Category = { id: "apps", name: { en: " Apps - Data ", cy: "" } }
const LISTED = [MON, APPS]

const HIDDEN = "Den\u200btal"
const LONG = "a".repeat(301)

describe("checkCategoryName (STY-245 S1)", () => {
  it("collapses white space in both languages, and takes no Welsh as none", () => {
    expect(
      checkCategoryName({ en: " Eye \t care ", cy: " Gofal  llygaid" }, LISTED),
    ).toEqual({ name: { en: "Eye care", cy: "Gofal llygaid" }, problems: {} })
    expect(checkCategoryName({ en: "Eye care", cy: "  " }, LISTED)).toEqual({
      name: { en: "Eye care", cy: "" },
      problems: {},
    })
  })

  it.each([
    ["no English", { en: " ", cy: "Llygaid" }, { en: "blank" }],
    [
      "both too long",
      { en: LONG, cy: LONG },
      { en: "too-long", cy: "too-long" },
    ],
    [
      "both with a character no one can see",
      { en: HIDDEN, cy: HIDDEN },
      { en: "invisible-character", cy: "invisible-character" },
    ],
    ["300 emoji, a code point each", { en: "😀".repeat(300), cy: "" }, {}],
    [
      "another's English, in another case",
      { en: "MON", cy: "" },
      { en: "taken" },
    ],
    [
      "another's English, but for white space",
      { en: "apps  -  data", cy: "" },
      { en: "taken" },
    ],
    // As the API tells names apart: neither folds accents nor punctuation.
    ["another's English with an accent", { en: "Môn", cy: "" }, {}],
    [
      "another's English with other punctuation",
      { en: "Apps & Data", cy: "" },
      {},
    ],
    [
      "another's Welsh, which the API checks",
      { en: "Anglesey", cy: "Môn" },
      {},
    ],
  ])("finds what is wrong with %s", (_case, typed, problems) => {
    expect(checkCategoryName(typed, LISTED).problems).toEqual(problems)
  })

  it.each([
    ["English", { en: `${HIDDEN}  ${LONG}`, cy: "" }, { en: "", cy: "Newydd" }],
    [
      "Welsh",
      { en: "Dental", cy: `${HIDDEN}  ${LONG}` },
      { en: "New", cy: "" },
    ],
  ])(
    "keeps %s left as it was exactly as stored, though it could not be given now (CHO-080 D5)",
    (_language, stored, change) => {
      const own = { id: "own", name: stored }
      const typed = { en: change.en || stored.en, cy: change.cy || stored.cy }

      expect(checkCategoryName(typed, [own], own)).toEqual({
        name: typed,
        problems: {},
      })
    },
  )

  it("lets a category keep or recase its own English, even one another shares", () => {
    const twin = { id: "twin", name: { en: "mon", cy: "" } }

    expect(
      checkCategoryName({ en: "Mon", cy: "Ynys Môn" }, [MON, twin], MON)
        .problems,
    ).toEqual({})
    expect(
      checkCategoryName({ en: "MON", cy: "Môn" }, LISTED, MON).problems,
    ).toEqual({})
  })
})

describe("a category's change (STY-245 S2)", () => {
  it.each([
    [{ en: "Mon", cy: "Môn" }, false],
    [{ en: "Mon", cy: "" }, true],
    [{ en: "Anglesey", cy: "Môn" }, true],
  ])("to %o changes it: %s", (name, changes) => {
    expect(changesCategory({ category: MON, name })).toBe(changes)
  })

  it.each([
    [
      "English",
      { en: "Anglesey", cy: "Môn" },
      { en: "Anglesey", cy: "Theirs" },
    ],
    ["Welsh, cleared,", { en: "Mon", cy: "" }, { en: "Their Mon", cy: "" }],
    ["name in both", { en: "Mine", cy: "Fy un" }, { en: "Mine", cy: "Fy un" }],
  ])(
    "keeps its %s over someone else's change, and theirs to the language left alone",
    (_what, name, pending) => {
      const current = { en: "Their Mon", cy: "Theirs" }

      expect(categoryConflict({ category: MON, name }, current)).toEqual({
        pending,
        current,
      })
    },
  )
})
