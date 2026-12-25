import { contrast } from "@roadmaps/design-tokens/testing"
import { describe, expect, it } from "vitest"

import {
  colourDifference,
  isHexColour,
  isLightColour,
} from "@/domain/roadmap/colour"
import { SIMILAR_COLOURS } from "@/domain/roadmap/colour-use"

import { FAMILY_PALETTE } from "./family-palette"

const COLOURS = FAMILY_PALETTE.flatMap<{ name: string; colour: string }>(
  ({ colours }) => colours,
)

describe("FAMILY_PALETTE", () => {
  it("holds each colour as a family does", () => {
    expect(COLOURS.filter(({ colour }) => !isHexColour(colour))).toEqual([])
  })

  it("offers no two colours that would be marked as similar, but DHCW's own navy and blue", () => {
    const alike = COLOURS.flatMap((one, index) =>
      COLOURS.slice(index + 1)
        .filter(
          (other) =>
            colourDifference(one.colour, other.colour) < SIMILAR_COLOURS,
        )
        .map((other) => [one.name, other.name]),
    )
    expect(alike).toEqual([["dhcwNavy", "dhcwBlue"]])
  })

  it("shows its tick and dot at 3:1 or more on every colour", () => {
    const [dark, light] = ["#212b32", "#ffffff"]
    const faint = COLOURS.filter(
      ({ colour }) =>
        contrast(isLightColour(colour) ? dark : light, colour) < 3,
    )
    expect(faint).toEqual([])
  })
})
