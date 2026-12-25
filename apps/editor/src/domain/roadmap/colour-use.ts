import { colourDifference, isHexColour } from "./colour"
import type { Family } from "./family"

/**
 * Below this difference (`colourDifference`) two families' colours are hard to tell apart
 * as the thin strips they are shown as. Every two of the colours a family is offered are
 * further apart, but for DHCW's own navy and blue.
 */
export const SIMILAR_COLOURS = 8

/** The families that have a colour already, or, if none does, one that looks like it. */
export interface ColourUse {
  kind: "same" | "similar"
  families: readonly Family[]
}

/** Who of `families` uses `colour`, or `null` for nobody, as of a colour not yet `#rrggbb`. */
export function colourUse(
  colour: string,
  families: readonly Family[],
): ColourUse | null {
  if (!isHexColour(colour)) return null
  const same = families.filter((family) => family.colour === colour)
  if (same.length > 0) return { kind: "same", families: same }
  const similar = families.filter(
    (family) => colourDifference(family.colour, colour) < SIMILAR_COLOURS,
  )
  return similar.length > 0 ? { kind: "similar", families: similar } : null
}
