import { describe, expect, it } from "vitest"

import { createI18n } from "./create-i18n"
import { formatNameList } from "./format-name-list"

const max = { max: 3 }

describe("formatNameList (STY-168 D9)", () => {
  const { t } = createI18n({ language: "en" })

  it.each([
    [[], ""],
    [["Carys Evans"], "Carys Evans"],
    [["Carys Evans", "Rhys Pritchard"], "Carys Evans and Rhys Pritchard"],
    [
      ["Carys Evans", "Rhys Pritchard", "Elin Jones"],
      "Carys Evans, Rhys Pritchard and Elin Jones",
    ],
  ])("joins %j in English", (names, expected) => {
    expect(formatNameList(names, t, max)).toBe(expected)
  })

  it("names at most `max` and counts the rest", () => {
    const four = ["A Ab", "B Bb", "C Cb", "D Db"]
    expect(formatNameList(four, t, max)).toBe("A Ab, B Bb, C Cb and 1 other")
    expect(formatNameList([...four, "E Eb"], t, max)).toBe(
      "A Ab, B Bb, C Cb and 2 others",
    )
  })

  it("writes Welsh 'a', and 'ac' before a vowel", () => {
    const cy = createI18n({ language: "cy" }).t
    expect(formatNameList(["Carys Evans", "Rhys Pritchard"], cy, max)).toBe(
      "Carys Evans a Rhys Pritchard",
    )
    expect(
      formatNameList(["Carys Evans", "Rhys Pritchard", "Elin Jones"], cy, max),
    ).toBe("Carys Evans, Rhys Pritchard ac Elin Jones")
    expect(formatNameList(["Carys Evans", "Ynyr Hughes"], cy, max)).toBe(
      "Carys Evans ac Ynyr Hughes",
    )
  })

  it("counts the rest in Welsh", () => {
    const cy = createI18n({ language: "cy" }).t
    const four = ["A Ab", "B Bb", "C Cb", "D Db"]
    expect(formatNameList(four, cy, max)).toBe("A Ab, B Bb, C Cb ac un arall")
    expect(formatNameList([...four, "E Eb"], cy, max)).toBe(
      "A Ab, B Bb, C Cb a 2 arall",
    )
  })
})
