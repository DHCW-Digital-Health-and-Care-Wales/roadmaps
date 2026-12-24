import { describe, expect, it } from "vitest"

import type { Category } from "./category"
import {
  categoryConflict,
  changesCategory,
  checkCategoryName,
} from "./category-changes"

// The rules themselves are `list-entry-name.test.ts`'s.
const category = (id: string, en: string, cy = ""): Category => ({
  id,
  name: { en, cy },
  retiredAt: null,
})
const MON = category("mon", "Mon", "Môn")
const APPS = category("apps", "Apps")

describe("checkCategoryName (STY-245 S1)", () => {
  it("finds another category's English name in use", () => {
    expect(checkCategoryName({ en: "mon", cy: "" }, [MON, APPS])).toEqual({
      name: { en: "mon", cy: "" },
      problems: { en: "taken" },
    })
  })

  it("lets a category recase its own English, or keep one another shares", () => {
    const twin = category("twin", "mon")

    expect(
      checkCategoryName({ en: "MON", cy: "Môn" }, [MON, APPS], MON).problems,
    ).toEqual({})
    expect(
      checkCategoryName({ en: "Mon", cy: "Ynys Môn" }, [MON, twin], MON)
        .problems,
    ).toEqual({})
  })
})

describe("a category's change (STY-245 S2)", () => {
  it.each([
    [{ en: "Mon", cy: "Môn" }, false],
    [{ en: "Mon", cy: "" }, true],
  ])("to %o changes it: %s", (name, changes) => {
    expect(changesCategory({ category: MON, name })).toBe(changes)
  })

  it("in conflict keeps what it changes over the current name", () => {
    const current = { en: "Their Mon", cy: "Eu Môn" }

    expect(
      categoryConflict(
        { category: MON, name: { en: "Anglesey", cy: "Môn" } },
        current,
      ),
    ).toEqual({ pending: { en: "Anglesey", cy: "Eu Môn" }, current })
  })
})
