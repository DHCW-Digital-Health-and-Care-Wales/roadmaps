// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/svelte"
import { afterEach, describe, expect, it } from "vitest"
import { goto } from "$app/navigation"
import ContentText from "../components/content-text.svelte"
import Sentence from "../components/sentence.svelte"
import { resolve } from "../test/kit-mocks.svelte"
import LanguageProbe from "../test/language-probe.svelte"
import {
  renderWithLanguage,
  resetTestNavigation,
} from "../test/render-with-language"
import { sentence, srOnly } from "./index"

afterEach(() => {
  resetTestNavigation()
})

function htmlWithoutComments(root: HTMLElement): string {
  const clone = root.cloneNode(true)
  if (!(clone instanceof HTMLElement)) {
    throw new Error("Expected cloned container to be an HTMLElement")
  }
  const walker = root.ownerDocument.createTreeWalker(
    clone,
    NodeFilter.SHOW_COMMENT,
  )
  const comments: Node[] = []
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    comments.push(node)
  }
  for (const comment of comments) {
    comment.parentNode?.removeChild(comment)
  }
  return clone.innerHTML
}

describe("provideLanguage", () => {
  it("takes the language and slug from the URL path", () => {
    renderWithLanguage(LanguageProbe, { url: "/product-roadmaps/cy/a/" })
    expect(screen.getByTestId("route").textContent).toBe("cy a")
    expect(screen.getByTestId("back-to-top").textContent).toBe("Nôl i’r brig")
    expect(screen.getByTestId("ctx-back-to-top").textContent).toBe(
      "Nôl i’r brig",
    )
    expect(document.documentElement.lang).toBe("cy")
  })

  it("uses the default language outside a language folder", () => {
    renderWithLanguage(LanguageProbe, { url: "/product-roadmaps/a/" })
    expect(screen.getByTestId("route").textContent).toBe("en a")
    expect(screen.getByTestId("back-to-top").textContent).toBe("Back to top")
    expect(document.documentElement.lang).toBe("en")
  })

  it("respects an explicit serverRoute override", () => {
    renderWithLanguage(LanguageProbe, {
      url: "/product-roadmaps/en/ignored/",
      serverRoute: { lang: "cy", slug: "producta" },
    })
    expect(screen.getByTestId("route").textContent).toBe("cy producta")
    expect(document.documentElement.lang).toBe("cy")
  })

  it("reacts to client-side navigation and browser Back without remounting", async () => {
    window.history.pushState(null, "", "/elsewhere/")
    renderWithLanguage(LanguageProbe, {
      url: "/product-roadmaps/en/a/#roadmap",
    })
    expect(screen.getByTestId("route").textContent).toBe("en a")
    expect(screen.getByTestId("back-to-top").textContent).toBe("Back to top")
    expect(document.documentElement.lang).toBe("en")

    await goto(resolve("cy/a/#roadmap"), { reset: false })

    await waitFor(() => {
      expect(screen.getByTestId("route").textContent).toBe("cy a")
    })
    expect(screen.getByTestId("back-to-top").textContent).toBe("Nôl i’r brig")
    expect(screen.getByTestId("ctx-back-to-top").textContent).toBe(
      "Nôl i’r brig",
    )
    expect(document.documentElement.lang).toBe("cy")
    expect(window.location.pathname).toBe("/product-roadmaps/cy/a/")
    expect(window.location.hash).toBe("#roadmap")

    window.history.back()
    await waitFor(() => {
      expect(screen.getByTestId("route").textContent).toBe("en a")
    })
    expect(screen.getByTestId("back-to-top").textContent).toBe("Back to top")
    expect(document.documentElement.lang).toBe("en")
    expect(window.location.pathname).toBe("/product-roadmaps/en/a/")
  })

  it("throws when useLanguage is called outside a provideLanguage subtree", () => {
    expect(() => render(LanguageProbe)).toThrow(
      "useLanguage must be used within a provideLanguage subtree",
    )
  })
})

describe("ContentText", () => {
  it("marks English fallback on a Welsh page and leaves Welsh plain", () => {
    renderWithLanguage(LanguageProbe, { lang: "cy" })

    const fallback = screen.getByTestId("content-fallback")
    const span = within(fallback).getByText("Board")
    expect(span.tagName).toBe("SPAN")
    expect(span.getAttribute("lang")).toBe("en")
    expect(fallback.textContent).toBe("Board")

    const welsh = screen.getByTestId("content-welsh")
    expect(welsh.querySelector("[lang]")).toBeNull()
    expect(welsh.textContent).toBe("Cymru")
  })

  it("leaves English unmarked on an English page and updates on switch", async () => {
    renderWithLanguage(LanguageProbe, { lang: "en" })

    const fallback = screen.getByTestId("content-fallback")
    expect(fallback.querySelector("[lang]")).toBeNull()
    expect(fallback.textContent).toBe("Board")

    await goto(resolve("cy/"), { reset: false })
    await waitFor(() => {
      expect(within(fallback).getByText("Board").getAttribute("lang")).toBe(
        "en",
      )
    })
  })

  it("renders standalone via renderWithLanguage with typed component props", () => {
    const { container } = renderWithLanguage(ContentText, {
      props: { value: { en: "Board", cy: "" } },
      lang: "cy",
    })
    expect(htmlWithoutComments(container)).toBe('<span lang="en">Board</span>')
  })
})

describe("Sentence", () => {
  it("renders a single plain SentencePart without extra wrappers", () => {
    const { container } = renderWithLanguage(Sentence, {
      props: { parts: sentence("Plain", srOnly(": hidden")) },
      lang: "en",
    })
    expect(htmlWithoutComments(container)).toBe(
      'Plain<span class="sr-only">: hidden</span>',
    )
  })

  it("renders sr-only spans and marked fallbacks with exact text", () => {
    renderWithLanguage(LanguageProbe, { lang: "cy" })

    const details = screen.getByTestId("sentence-details")
    expect(details.textContent).toBe("Beth mae hyn yn ei gwmpasu: Card title")
    const hidden = details.querySelector("span.sr-only")
    expect(hidden?.textContent).toBe(": Card title")
    expect(hidden?.querySelector('span[lang="en"]')?.textContent).toBe(
      "Card title",
    )
  })

  it("renders slot snippets inside catalogue sentences", () => {
    renderWithLanguage(LanguageProbe, { lang: "en" })

    const slotParagraph = screen.getByTestId("sentence-slot")
    expect(slotParagraph.textContent).toBe(
      "All content is available under the Open Government Licence v3.0, except where otherwise stated",
    )
    const link = within(slotParagraph).getByRole("link", {
      name: "Open Government Licence v3.0",
    })
    expect(link.getAttribute("href")).toBe("https://example.org/licence")
  })
})
