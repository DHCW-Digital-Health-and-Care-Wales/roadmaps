// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/svelte"
import { afterEach, expect, test, vi } from "vitest"
import BackToTopHarness from "../test/back-to-top-harness.svelte"
import {
  renderWithLanguage,
  resetTestNavigation,
} from "../test/render-with-language"

afterEach(() => {
  resetTestNavigation()
  vi.unstubAllGlobals()
})

test("scrolls to the top explicitly when clicked", async () => {
  const scrollTo = vi.fn()
  vi.stubGlobal("scrollTo", scrollTo)
  renderWithLanguage(BackToTopHarness)
  Object.defineProperty(window, "scrollY", { value: 500, configurable: true })
  await fireEvent.scroll(window)
  await fireEvent.click(screen.getByRole("link", { name: /back to top/i }))
  expect(document.activeElement?.id).toBe("top")
  expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0 })
})
