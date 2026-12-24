import { describe, expect, it } from "vitest"

import { organisationLabel } from "./organisation"

describe("organisationLabel (STY-272 S4)", () => {
  it.each([
    ["en", "HEIW", "en", null],
    ["cy", "AaGIC", "cy", null],
  ] as const)(
    "leaves out an abbreviation that repeats the short name, in %s",
    (language, text, written, abbreviation) => {
      expect(
        organisationLabel(
          {
            shortName: { en: "HEIW", cy: "AaGIC" },
            abbreviation: { en: "HEIW", cy: "AaGIC" },
          },
          language,
        ),
      ).toEqual({ shortName: { text, language: written }, abbreviation })
    },
  )

  it("resolves each part on its own, so either may be the English", () => {
    expect(
      organisationLabel(
        {
          shortName: { en: "Swansea Bay", cy: "Bae Abertawe" },
          abbreviation: { en: "SBUHB", cy: "" },
        },
        "cy",
      ),
    ).toEqual({
      shortName: { text: "Bae Abertawe", language: "cy" },
      abbreviation: { text: "SBUHB", language: "en" },
    })
  })

  it("has no abbreviation for an organisation with none", () => {
    expect(
      organisationLabel(
        { shortName: { en: "All Wales", cy: "" }, abbreviation: null },
        "en",
      ).abbreviation,
    ).toBeNull()
  })
})
