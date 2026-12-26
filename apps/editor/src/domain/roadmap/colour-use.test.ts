import { describe, expect, it } from "vitest"

import { colourUse } from "./colour-use"
import type { Family } from "./family"

const family = (en: string, colour: string): Family => ({
  id: en,
  name: { en, cy: "" },
  colour,
})
const CORE = family("Core Platform & APIs", "#325a8a")
const DATA = family("National Data Resource", "#325083")
const PLUM = family("Citizen Services", "#7c2855")
const FAMILIES = [CORE, DATA, PLUM]

describe("colourUse", () => {
  it.each([
    ["a colour one has", "#7c2855", { kind: "same", families: [PLUM] }],
    // Core Platform & APIs' looks like it too, which the exact match goes before.
    [
      "a colour one has and another is like",
      "#325083",
      { kind: "same", families: [DATA] },
    ],
    [
      "a colour like two",
      "#004281",
      { kind: "similar", families: [CORE, DATA] },
    ],
    // 5.3 from Core Platform & APIs', and 8.3 from National Data Resource's.
    [
      "a colour like one of two blues",
      "#005eb8",
      { kind: "similar", families: [CORE] },
    ],
    ["a colour like none", "#007f3b", null],
    ["a colour not yet typed in full", "#7c28", null],
  ])("finds who uses %s", (_, colour, expected) => {
    expect(colourUse(colour, FAMILIES)).toEqual(expected)
  })
})
