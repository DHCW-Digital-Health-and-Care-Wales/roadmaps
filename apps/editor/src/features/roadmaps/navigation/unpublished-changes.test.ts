import { screen, waitFor, within } from "@testing-library/dom"
import userEvent from "@testing-library/user-event"
import { flushSync, tick } from "svelte"
import { afterEach, describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createI18n } from "@/i18n"
import { DESKTOP_WIDTH } from "@/lib/media-queries"
import { connected } from "@/test/connected-state"
import { matchMediaQueries } from "@/test/media-query"

import { AS_PLAIN_WORDS } from "../plain-words"
import {
  navigateToPath,
  renderNavigationShell,
  type RenderNavigationShellOptions,
} from "../testing/render-navigation-shell"

// STY-055: which roadmaps have unpublished changes, from any page: a dot on each in the
// shell's navigation and under "All roadmaps" how many (S1 to S4, D1, D3); the phone's
// menu button saying so (D4). STY-063: the count leads to the one roadmap with changes,
// and with two or more shows only those roadmaps.

const family = { en: "Care Closer to Home", cy: "Gofal yn Nes at Adref" }
const PRODUCT_A = createTestRoadmap("producta", "Product A roadmap", { family })
const PRODUCT_B = createTestRoadmap("productb", "Product B roadmap", { family })
const PRODUCT_C = createTestRoadmap("productc", "Product C roadmap")
const ROADMAPS = [PRODUCT_A, PRODUCT_B, PRODUCT_C]

afterEach(() => {
  localStorage.clear()
})

const navigation = () => screen.getByRole("navigation", { name: "Roadmaps" })
/** The shell's live region that says the count, empty until there has been one. */
function announcement(): HTMLElement {
  const region = document.querySelector<HTMLElement>("[aria-live=polite]")
  if (!region) throw new Error("The shell has no live region")
  return region
}
/** The navigation's entry for the count: a button, a link, or text where it leads nowhere. */
const countEntry = () =>
  within(navigation()).queryByText(/^\d+ roadmaps? ha(s|ve) unpublished/)
const countName = /^\d+ roadmaps? ha(s|ve) unpublished changes$/
const countLink = () =>
  within(navigation()).getByRole("link", { name: countName })
const countButton = () =>
  within(navigation()).getByRole("button", { name: countName })
const total = (count: number) =>
  count === 1
    ? "1 roadmap has unpublished changes"
    : `${String(count)} roadmaps have unpublished changes`

async function renderShell(options: RenderNavigationShellOptions = {}) {
  const user = userEvent.setup()
  const rendered = renderNavigationShell({
    authState: connected,
    roadmaps: ROADMAPS,
    url: "/families",
    ...options,
  })
  await waitFor(() => {
    expect(rendered.queryClient.isFetching()).toBe(0)
  })
  return { user, ...rendered }
}

describe("on a desktop", () => {
  it("shows no count and no dot while nothing is pending (S3)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    await renderShell()

    await within(navigation()).findByRole("link", { name: "Product A roadmap" })
    expect(announcement()).toHaveTextContent(/^$/)
    expect(countEntry()).not.toBeInTheDocument()
    expect(
      within(navigation()).queryByText(/unpublished changes/),
    ).not.toBeInTheDocument()
  })

  it("says how many roadmaps have unpublished changes from the families page, and marks each (S1, D1)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { markChanged } = await renderShell()
    markChanged(PRODUCT_A)
    markChanged(PRODUCT_B)

    expect(countButton()).toHaveTextContent(total(2))
    expect(announcement()).toHaveTextContent(total(2))
    const nav = within(navigation())
    expect(
      nav.getByRole("link", { name: "Product A roadmap, unpublished changes" }),
    ).toBeInTheDocument()
    expect(
      nav.getByRole("link", { name: "Product B roadmap, unpublished changes" }),
    ).toBeInTheDocument()
    expect(
      nav.getByRole("link", { name: "Product C roadmap" }),
    ).toBeInTheDocument()
    // The dot is shape alone; the name says it in words.
    const dot = (name: string) =>
      nav
        .getByRole("link", { name })
        .querySelector("[data-slot=unpublished-dot]")
    expect(dot("Product A roadmap, unpublished changes")).toBeInTheDocument()
    expect(dot("Product C roadmap")).toBeNull()
  })

  it("leads to the roadmap with changes while it is the only one, and to nothing on its own page, where only that roadmap is the current page (STY-063 S5; S2)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { markChanged } = await renderShell()
    markChanged(PRODUCT_B)

    expect(countLink()).toHaveAttribute("href", "#/roadmaps/productb")
    navigateToPath("/roadmaps/productb", { roadmapId: "productb" })

    await screen.findByRole("heading", { level: 1, name: "Product B roadmap" })
    expect(countEntry()).toHaveTextContent(total(1))
    expect(
      within(navigation()).queryByRole("link", { name: countName }),
    ).not.toBeInTheDocument()
    expect(
      within(navigation()).queryByRole("button", { name: countName }),
    ).not.toBeInTheDocument()
    // Only the roadmap open is the current page, not the count.
    await waitFor(() => {
      expect(
        within(navigation())
          .getAllByRole("link")
          .filter((link) => link.hasAttribute("aria-current")),
      ).toHaveLength(1)
    })
  })

  it("drops the count and the dot as a roadmap's last change goes (S3)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { markChanged, clearChanged } = await renderShell()
    markChanged(PRODUCT_A)
    expect(announcement()).toHaveTextContent(total(1))

    clearChanged("producta")

    // Nothing shows, and a screen reader is told that none is left.
    await waitFor(() => {
      expect(announcement()).toHaveTextContent("No roadmaps have unpublished")
    })
    expect(
      within(navigation()).queryByRole("link", { name: /^\d+ roadmaps? ha/ }),
    ).not.toBeInTheDocument()
    expect(
      within(navigation()).getByRole("link", { name: "Product A roadmap" }),
    ).toBeInTheDocument()
  })

  it("speaks only when the number changes, not on a second edit or as the Product Lead moves between pages (S4)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { markChanged } = await renderShell()
    const region = announcement()
    markChanged(PRODUCT_A, "First edit")
    expect(region).toBe(announcement())
    expect(region).toHaveTextContent(total(1))

    const mutations: MutationRecord[] = []
    const observer = new MutationObserver((records) => {
      mutations.push(...records)
    })
    observer.observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    })
    markChanged(PRODUCT_A, "Second edit")
    // The count's entry in the navigation turns to text and back as its roadmap opens.
    navigateToPath("/roadmaps/producta", { roadmapId: "producta" })
    navigateToPath("/families")
    observer.disconnect()

    expect(mutations).toEqual([])
    markChanged(PRODUCT_B)
    expect(region).toHaveTextContent(total(2))
  })

  it("does not speak again as the language changes (S4)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { markChanged, i18n } = await renderShell()
    markChanged(PRODUCT_A)
    const mutations: MutationRecord[] = []
    const observer = new MutationObserver((records) => {
      mutations.push(...records)
    })
    observer.observe(announcement(), {
      childList: true,
      characterData: true,
      subtree: true,
    })

    await i18n.changeLanguage("cy")
    await tick()
    observer.disconnect()

    expect(mutations).toEqual([])
  })

  it("keeps the dots and the count folded to a rail (D3)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    localStorage.setItem("roadmaps.navigation", "folded")
    const { markChanged } = await renderShell()
    markChanged(PRODUCT_A)
    markChanged(PRODUCT_B)

    expect(
      within(navigation()).getByRole("button", { name: total(2) }),
    ).toHaveTextContent("2")
    expect(
      within(navigation()).getByRole("link", {
        name: /^PA Product A roadmap, unpublished changes$/,
      }),
    ).toBeInTheDocument()
    expect(
      within(navigation()).getByRole("link", {
        name: /^PC Product C roadmap$/,
      }),
    ).toBeInTheDocument()
  })

  it("says it as text alone while the roadmaps are not read, as after Disconnect keeps the changes", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { markChanged, authClient } = await renderShell()
    markChanged(PRODUCT_A)
    markChanged(PRODUCT_B)

    flushSync(() => {
      authClient.disconnect()
    })

    await waitFor(() => {
      expect(
        within(navigation()).queryByRole("link", { name: "Product A roadmap" }),
      ).not.toBeInTheDocument()
    })
    expect(announcement()).toHaveTextContent(total(2))
    // Nothing to press, while the roadmaps are unread (STY-063 S9).
    expect(countEntry()).toHaveTextContent(total(2))
    expect(
      within(navigation()).queryByRole("link", { name: countName }),
    ).not.toBeInTheDocument()
    expect(
      within(navigation()).queryByRole("button", { name: countName }),
    ).not.toBeInTheDocument()
  })
})

describe("on a phone", () => {
  const menuButton = (name: string) =>
    within(screen.getByRole("banner")).getByRole("button", { name })

  it("has a plain menu button while nothing is pending, and says how many once something is (D4)", async () => {
    const { markChanged } = await renderShell()
    expect(menuButton("Menu")).toBeInTheDocument()

    // The dot is shape alone, named by the button.
    expect(
      menuButton("Menu").querySelector("[data-slot=unpublished-dot]"),
    ).toBeNull()

    markChanged(PRODUCT_A)
    expect(menuButton(`Menu, ${total(1)}`)).toBeInTheDocument()
    expect(
      menuButton(`Menu, ${total(1)}`).querySelector(
        "[data-slot=unpublished-dot]",
      ),
    ).toBeInTheDocument()
    markChanged(PRODUCT_B)
    expect(menuButton(`Menu, ${total(2)}`)).toBeInTheDocument()
  })

  it("tells a screen reader of the count with the drawer closed (S4, D4)", async () => {
    const { markChanged } = await renderShell()
    expect(announcement()).toHaveTextContent(/^$/)

    markChanged(PRODUCT_A)
    expect(announcement()).toHaveTextContent(total(1))
    markChanged(PRODUCT_B)
    expect(announcement()).toHaveTextContent(total(2))
    expect(
      screen.queryByRole("navigation", { name: "Roadmaps" }),
    ).not.toBeInTheDocument()
  })

  it("shows the dots and the count inside the drawer (D4)", async () => {
    const { user, markChanged } = await renderShell()
    markChanged(PRODUCT_A)
    markChanged(PRODUCT_B)

    await user.click(menuButton(`Menu, ${total(2)}`))

    const drawer = await screen.findByRole("dialog", { name: "Menu" })
    const nav = within(within(drawer).getByRole("navigation"))
    expect(nav.getByRole("button", { name: total(2) })).toBeInTheDocument()
    expect(
      nav.getByRole("link", { name: "Product A roadmap, unpublished changes" }),
    ).toBeInTheDocument()
  })
})

describe("in Welsh", () => {
  const { t } = createI18n({ language: "cy" })

  it("names the count with the noun in its right form, and the menu button with it", () => {
    expect(t("layout.navigation.unpublished", { count: 1 })).toBe(
      "1 map trywydd â newidiadau heb eu cyhoeddi",
    )
    expect(t("layout.navigation.unpublished", { count: 2 })).toBe(
      "2 fap trywydd â newidiadau heb eu cyhoeddi",
    )
    expect(t("layout.navigation.unpublished", { count: 7 })).toBe(
      "7 o fapiau trywydd â newidiadau heb eu cyhoeddi",
    )
    expect(t("layout.navigation.menuUnpublished", { roadmaps: 2 })).toBe(
      "Dewislen, 2 fap trywydd â newidiadau heb eu cyhoeddi",
    )
  })

  it("names a roadmap with a dot", () => {
    expect(
      t("roadmaps.navigation.changed", {
        name: "Product A",
        ...AS_PLAIN_WORDS,
      }),
    ).toBe("Product A, newidiadau heb eu cyhoeddi")
  })
})
