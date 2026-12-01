import { describe, expect, it } from "vitest"

import { isHexColour } from "./colour"

describe("isHexColour", () => {
  it.each([
    ["#12a3c9", true],
    ["#12A3C9", false],
    ["#fff", false],
    ["12a3c9", false],
    ["#12a3c9 ", false],
    ["url(https://example.test/)", false],
    ["", false],
  ])("%j is a colour: %s", (value, expected) => {
    expect(isHexColour(value)).toBe(expected)
  })
})
