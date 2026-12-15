// @vitest-environment jsdom
import { screen, within } from "@testing-library/svelte"
import { afterEach, describe, expect, it } from "vitest"
import type { Organisation } from "../lib/types"
import HeaderFilterHarness from "../test/header-filter-harness.svelte"
import {
  renderWithLanguage,
  resetTestNavigation,
} from "../test/render-with-language"

// As the public read API gives it: no Welsh short name (STY-158 D5).
const englishOnly: Organisation = {
  id: "hb",
  code: "HB",
  group: "other-nhs-wales-bodies",
  shortName: { en: "Board", cy: "" },
  name: { en: "Health Board", cy: "" },
  national: false,
}

afterEach(() => {
  resetTestNavigation()
})

describe("the header's filter", () => {
  it("marks an English short name in its sentences on a Welsh page", () => {
    renderWithLanguage(HeaderFilterHarness, {
      lang: "cy",
      props: { org: englishOnly },
    })

    // The chip's sentence for screen readers and the strip's visible one.
    const sentences = screen.getAllByText(/Wedi’i hidlo yn ôl/)
    expect(sentences).toHaveLength(2)
    for (const sentence of sentences) {
      expect(within(sentence).getByText("Board").getAttribute("lang")).toBe(
        "en",
      )
    }
  })
})
