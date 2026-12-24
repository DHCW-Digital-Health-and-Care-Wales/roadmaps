import { describe, expect, it } from "vitest"

import { collapseWhiteSpace, foldText, nameKey } from "./text"

describe("foldText", () => {
  it("lower-cases and removes accents", () => {
    expect(foldText("Single Récord ŴY")).toBe("single record wy")
  })
})

describe("collapseWhiteSpace", () => {
  it("collapses runs of white space and trims ends", () => {
    expect(collapseWhiteSpace("  Wheelchair\t  users \r\n")).toBe(
      "Wheelchair users",
    )
  })
})

describe("nameKey", () => {
  it("matches names ignoring case, accents, spaces and punctuation", () => {
    expect(nameKey("single-record")).toBe(nameKey(" Single Récord "))
  })

  it("keeps letters of any script, and matches a name of only punctuation as written", () => {
    expect(nameKey("Ωμέγα")).toBe("ωμεγα")
    expect(nameKey(" & ")).toBe("&")
  })
})
