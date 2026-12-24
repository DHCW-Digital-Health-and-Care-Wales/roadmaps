import { describe, expect, it } from "vitest"

import type { Category } from "@/domain/roadmap/category"

import { sortCategories } from "./sort-categories"

function category(id: string, en: string, cy = ""): Category {
  return { id, name: { en, cy }, retiredAt: null }
}

// Out of order in both languages, as a spreadsheet's rows may be.
const LISTED = [
  category("a", "Tests", "Llygaid"),
  category("b", "Eyes", "Lwc"),
  category("c", "Care", "Chwarae"),
  category("d", "Dental", "Cyfathrebu"),
  category("e", "Élite"),
]

describe("sortCategories (STY-245 D10)", () => {
  it.each([
    ["en", ["Care", "Dental", "Élite", "Eyes", "Tests"]],
    // `ch` and `ll` are letters of their own, after `c` and `l`.
    ["cy", ["Cyfathrebu", "Chwarae", "Élite", "Lwc", "Llygaid"]],
  ] as const)(
    "orders them by the name shown in %s, as its readers do",
    (language, names) => {
      expect(
        sortCategories(LISTED, language).map(
          ({ name }) => (language === "cy" && name.cy) || name.en,
        ),
      ).toEqual(names)
    },
  )

  it("orders those shown alike by ID, and leaves the list as it was", () => {
    const listed = [category("z", "Care"), category("b", "Care")]

    expect(sortCategories(listed, "en").map(({ id }) => id)).toEqual(["b", "z"])
    expect(listed.map(({ id }) => id)).toEqual(["z", "b"])
  })
})
