import { describe, expect, it } from "vitest"

import { isHexColour } from "./colour"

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
