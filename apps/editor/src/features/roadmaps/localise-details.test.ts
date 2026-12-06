import { describe, expect, it } from "vitest"

import type { LocalisedDetails } from "@/domain/roadmap/roadmap-item"

import { localiseDetails } from "./localise-details"

/** An English outline and a Welsh one of another length and nesting, as an API holds. */
const BILINGUAL: LocalisedDetails = {
  en: [
    { text: "Plan", level: 0 },
    { text: "Survey wards", level: 1 },
    { text: "Build", level: 0 },
  ],
  cy: [
    { text: "Cynllunio ac adeiladu", level: 0 },
    { text: "Arolygu wardiau", level: 1 },
    { text: "Ar bob safle", level: 2 },
    { text: "Profi", level: 1 },
  ],
}

const ENGLISH_ONLY: LocalisedDetails = { en: BILINGUAL.en, cy: [] }

describe("localiseDetails", () => {
  it.each([
    {
      shows: "the English outline in the English interface",
      details: BILINGUAL,
      language: "en" as const,
      expected: BILINGUAL.en,
    },
    {
      shows:
        "the Welsh outline whole, its own length and nesting, in the Welsh interface",
      details: BILINGUAL,
      language: "cy" as const,
      expected: BILINGUAL.cy,
    },
    {
      shows:
        "the English outline whole, marked English, in the Welsh interface with no Welsh",
      details: ENGLISH_ONLY,
      language: "cy" as const,
      expected: BILINGUAL.en.map((line) => ({ ...line, lang: "en" })),
    },
    {
      shows: "nothing for no details",
      details: { en: [], cy: [] },
      language: "cy" as const,
      expected: [],
    },
  ])("shows $shows", ({ details, language, expected }) => {
    expect(localiseDetails(details, language)).toStrictEqual(expected)
  })
})
