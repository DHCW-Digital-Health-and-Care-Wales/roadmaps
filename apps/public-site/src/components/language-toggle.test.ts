// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/svelte"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import LanguageToggleHarness from "../test/language-toggle-harness.svelte"
import {
  renderWithLanguage,
  resetTestNavigation,
} from "../test/render-with-language"

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  resetTestNavigation()
  vi.restoreAllMocks()
})

describe("LanguageToggle", () => {
  it("links to the same page in each language", () => {
    renderWithLanguage(LanguageToggleHarness, {
      url: "/product-roadmaps/en/a/",
    })
    const welsh = screen.getByRole("link", { name: "Cymraeg" })
    const english = screen.getByRole("link", { name: "English" })
    expect(welsh.getAttribute("href")).toBe("/product-roadmaps/cy/a/")
    expect(welsh.getAttribute("aria-current")).toBeNull()
    expect(english.getAttribute("aria-current")).toBe("page")
  })

  it("switches without a reload, keeping the place on the page", async () => {
    const scrollTo = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => undefined)
    renderWithLanguage(LanguageToggleHarness, {
      url: "/product-roadmaps/en/a/#roadmap",
    })
    await fireEvent.click(screen.getByRole("link", { name: "Cymraeg" }))

    expect(window.location.pathname).toBe("/product-roadmaps/cy/a/")
    expect(window.location.hash).toBe("#roadmap")
    expect(scrollTo).not.toHaveBeenCalled()
    expect(screen.getByTestId("route").textContent).toBe("cy a")
    expect(screen.getByTestId("back-to-top").textContent).toBe("Nôl i’r brig")
    expect(document.documentElement.lang).toBe("cy")
    expect(window.localStorage.getItem("dhcw-product-roadmaps-lang")).toBe("cy")
  })

  it("goes back to the other language with the browser's Back", async () => {
    window.history.pushState(null, "", "/elsewhere/")
    renderWithLanguage(LanguageToggleHarness, {
      url: "/product-roadmaps/en/a/#roadmap",
    })
    await fireEvent.click(screen.getByRole("link", { name: "Cymraeg" }))
    expect(screen.getByTestId("route").textContent).toBe("cy a")

    window.history.back()
    await waitFor(() => {
      expect(screen.getByTestId("route").textContent).toBe("en a")
    })
    expect(document.documentElement.lang).toBe("en")
    expect(window.location.pathname).toBe("/product-roadmaps/en/a/")
  })

  it("adds no history entry for the current language", async () => {
    renderWithLanguage(LanguageToggleHarness, {
      url: "/product-roadmaps/en/a/",
    })
    const before = window.history.length
    await fireEvent.click(screen.getByRole("link", { name: "English" }))
    expect(window.history.length).toBe(before)
  })
})
