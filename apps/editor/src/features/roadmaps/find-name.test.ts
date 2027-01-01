import { describe, expect, it } from "vitest"

import { findIn, findName, searchKey } from "./find-name"

describe("searchKey", () => {
  it("folds case and accents, and runs spaces together", () => {
    expect(searchKey("  FFÔN   Iechyd ")).toBe("ffon iechyd")
  })

  it("reads a curly apostrophe as a straight one", () => {
    expect(searchKey("i’r claf")).toBe("i'r claf")
  })

  it("is blank for blank text", () => {
    expect(searchKey(" \t ")).toBe("")
  })
})

describe("findIn", () => {
  it("finds the part of the text the search holds, as the text spells it", () => {
    const text = "Ffôn Iechyd helpline"
    const part = findIn(text, searchKey("FFON"))
    expect(part && text.slice(part.start, part.end)).toBe("Ffôn")
  })

  it("keeps a decomposed accent with its letter", () => {
    const text = "Caffé roadmap"
    const part = findIn(text, searchKey("caffe"))
    expect(part && text.slice(part.start, part.end)).toBe("Caffé")
  })

  it("finds the part after a character written in two code units, such as an emoji", () => {
    const text = "🩺 Care record viewer"
    const part = findIn(text, searchKey("care"))
    expect(part && text.slice(part.start, part.end)).toBe("Care")
  })

  it("runs a title's spaces together, as the search's are and the page shows them", () => {
    const text = "Shared  care plans"
    const part = findIn(text, searchKey("shared care"))
    expect(part && text.slice(part.start, part.end)).toBe("Shared  care")
  })

  it("finds nothing for a blank search or a missing one", () => {
    expect(findIn("Care record viewer", "")).toBeNull()
    expect(findIn("Care record viewer", "xyz")).toBeNull()
  })
})

describe("findName (STY-317)", () => {
  const name = { en: "Patient safety", cy: "Diogelwch cleifion" }
  const at = (start: number, end: number) => ({ start, end })

  it("finds the name on screen first, in either interface language", () => {
    const both = { en: "Data sharing", cy: "Rhannu data" }
    expect(findName(both, "data", "en")).toEqual({
      shown: at(0, 4),
      other: null,
    })
    expect(findName(both, "data", "cy")).toEqual({
      shown: at(7, 11),
      other: null,
    })
  })

  it("gives the other language's name where that alone holds it", () => {
    expect(findName(name, "cleif", "en")).toEqual({
      shown: null,
      other: { text: "Diogelwch cleifion", lang: "cy", part: at(10, 15) },
    })
    expect(findName(name, "safety", "cy")).toEqual({
      shown: null,
      other: { text: "Patient safety", lang: "en", part: at(8, 14) },
    })
  })

  it("has no other language for a name with no Welsh", () => {
    const english = { en: "Patient safety", cy: "" }
    expect(findName(english, "safety", "cy")).toEqual({
      shown: at(8, 14),
      other: null,
    })
    expect(findName(english, "cleif", "cy")).toEqual({
      shown: null,
      other: null,
    })
  })
})
