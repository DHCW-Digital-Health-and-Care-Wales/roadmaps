import { describe, expect, it } from "vitest"

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Language } from "@/i18n"
import { renderWithI18n } from "@/test/render-with-i18n"

import ContentTextSentence from "../testing/content-text-sentence.svelte"
import ContentText from "./content-text.svelte"
import ShownText from "./shown-text.svelte"
import WrittenText from "./written-text.svelte"

const english: LocalisedText = { en: "First item", cy: "" }
const welsh: LocalisedText = { en: "First item", cy: "Eitem gyntaf" }

/** Content in a sentence of the catalogue, as the removal question asks it. */
function inSentence(title: LocalisedText, language: Language) {
  return renderWithI18n(ContentTextSentence, {
    props: { title },
    language,
  }).container
}

// Strip Svelte 5 hydration comment markers (`<!---->`) when asserting rendered HTML.
function htmlOf(container: HTMLElement): string {
  return container.innerHTML.replaceAll("<!---->", "")
}

// Which content is marked is `showContent`'s rule (`shown-content.test.ts`); this holds
// how the component and a sentence around it carry the mark.
describe("ContentText, WrittenText and ShownText", () => {
  it("puts English shown in Welsh on an element of its own, marked English (S1)", () => {
    const { container } = renderWithI18n(ContentText, {
      props: { value: english },
      language: "cy",
    })
    expect(htmlOf(container)).toBe('<span lang="en">First item</span>')
  })

  it("shows content in the interface's language as text alone (S1)", () => {
    const { container } = renderWithI18n(ContentText, {
      props: { value: welsh },
      language: "cy",
    })
    expect(htmlOf(container)).toBe("Eitem gyntaf")
  })

  it("marks only the English inside a Welsh sentence (S2)", () => {
    expect(htmlOf(inSentence(english, "cy"))).toBe(
      '<p>Tynnu “<span lang="en">First item</span>”?</p>',
    )
  })

  it("marks nothing in an English sentence (S1)", () => {
    expect(htmlOf(inSentence(english, "en"))).toBe(
      "<p>Remove “First item”?</p>",
    )
  })

  it("marks WrittenText when written differs from interface language, and renders ShownText", () => {
    const writtenInCy = renderWithI18n(WrittenText, {
      props: { text: "Health Board", written: "en" },
      language: "cy",
    })
    expect(htmlOf(writtenInCy.container)).toBe(
      '<span lang="en">Health Board</span>',
    )

    const shown = renderWithI18n(ShownText, {
      props: { content: { text: "Bwrdd Iechyd", lang: "cy" } },
    })
    expect(htmlOf(shown.container)).toBe('<span lang="cy">Bwrdd Iechyd</span>')
  })
})
