import { describe, expect, it } from "vitest"

import { colourDifference, isHexColour } from "./colour"

describe("isHexColour", () => {
  it.each([
    ["#12a3c9", true],
    ["#12A3C9", false],
    ["#079", false],
    ["#00796", false],
    ["#00796bb", false],
    ["#0g796b", false],
    ["00796b", false],
    ["#12a3c9 ", false],
    ["teal", false],
    ["url(https://example.test/)", false],
    ["", false],
  ])("%j is a colour: %s", (value, expected) => {
    expect(isHexColour(value)).toBe(expected)
  })
})

describe("colourDifference", () => {
  // CIEDE2000's own values: the formula matched the pairs Sharma, Wu and Dalal published
  // (2005) when it was written.
  it.each([
    ["#00796b", "#00796b", 0],
    ["#000000", "#ffffff", 100],
    ["#325a8a", "#325083", 3.88],
    ["#b9975b", "#aa8630", 7.3],
    ["#d5281b", "#ce762e", 20.53],
    ["#330072", "#7c2855", 21.8],
    // Pinks either side of a hue of 0, which the formula goes the short way round.
    ["#a83c60", "#a83c70", 4.67],
  ])("%s and %s look %f apart, either way round", (one, other, expected) => {
    expect(colourDifference(one, other)).toBeCloseTo(expected, 1)
    expect(colourDifference(other, one)).toBeCloseTo(expected, 1)
  })
})
