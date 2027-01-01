import { describe, expect, it } from "vitest"

import { searchKey } from "./searchable-text"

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
