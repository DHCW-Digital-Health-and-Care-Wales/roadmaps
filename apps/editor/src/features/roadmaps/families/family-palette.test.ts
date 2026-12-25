import { contrast, resolvedRoles } from "@roadmaps/design-tokens/testing"
import shared from "@roadmaps/design-tokens/tokens.css?raw"
import { describe, expect, it } from "vitest"

import {
  colourDifference,
  isHexColour,
  isLightColour,
} from "@/domain/roadmap/colour"
import { SIMILAR_BELOW } from "@/domain/roadmap/colour-use"
import css from "@/styles/globals.css?raw"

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
          (other) => colourDifference(one.colour, other.colour) < SIMILAR_BELOW,
        )
        .map((other) => [one.name, other.name]),
    )
    expect(alike).toEqual([["dhcwNavy", "dhcwBlue"]])
  })

  it.each(["light", "dark"])(
    "shows its tick and dot at 3:1 or more on every colour in the %s theme",
    (theme) => {
      const roles = resolvedRoles(shared, css, theme)
      const faint = COLOURS.filter(({ colour }) => {
        const ink = isLightColour(colour) ? "focus" : "header"
        return contrast(roles[`--${ink}-foreground`] ?? "", colour) < 3
      })
      expect(faint).toEqual([])
    },
  )
})
