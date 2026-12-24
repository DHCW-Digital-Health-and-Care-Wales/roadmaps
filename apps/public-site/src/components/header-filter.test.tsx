// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { Organisation } from "../lib/types"
import { FilterChip, FilterStrip } from "./header-filter"
import { LanguageProvider } from "./language-provider"

// As the public read API gives it: no Welsh short name (STY-158 D5).
const englishOnly: Organisation = {
  key: "hb",
  code: "HB",
  group: "other-nhs-wales-bodies",
  shortName: { en: "Board", cy: "" },
  name: { en: "Health Board", cy: "" },
  national: false,
}

afterEach(() => {
  cleanup()
  window.history.replaceState(null, "", "/")
})

describe("the header's filter", () => {
  it("marks an English short name in its sentences on a Welsh page", () => {
    window.history.replaceState(null, "", "/product-roadmaps/cy/")
    render(
      <LanguageProvider>
        <FilterChip org={englishOnly} />
        <FilterStrip org={englishOnly} />
      </LanguageProvider>,
    )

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
