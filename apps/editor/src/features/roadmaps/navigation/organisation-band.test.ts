import { screen, within } from "@testing-library/dom"
import { afterEach, describe, expect, it } from "vitest"

import { NAVIGATION_STORAGE_KEY } from "@/components/layout/navigation-preference"
import type { ApiSession } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Language } from "@/i18n"
import { DESKTOP_WIDTH } from "@/lib/media-queries"
import { matchMediaQueries } from "@/test/media-query"

import { renderNavigationShell } from "../testing/render-navigation-shell"

const NAME_EN = "Digital Health and Care Wales"
const NAME_CY = "Iechyd a Gofal Digidol Cymru"

afterEach(() => {
  localStorage.clear()
})

function sessionOf(tenantSlug: string): ApiSession {
  const [membership] = createTestApiSession().memberships
  if (!membership) throw new Error("The test session has a membership")
  return createTestApiSession({
    memberships: [{ ...membership, tenantSlug }],
  })
}

function renderBand({
  tenantSlug = "dhcw",
  language = "en",
  folded = false,
}: { tenantSlug?: string; language?: Language; folded?: boolean } = {}) {
  matchMediaQueries(DESKTOP_WIDTH)
  if (folded) localStorage.setItem(NAVIGATION_STORAGE_KEY, "folded")
  renderNavigationShell({
    authMode: "api",
    authState: apiConnected(sessionOf(tenantSlug)),
    url: `/${tenantSlug}/`,
    params: { tenantSlug },
    language,
  })
  return sidebar()
}

/** The sidebar, whose head the band is, above the navigation landmark. */
function sidebar() {
  const element = document.querySelector<HTMLElement>(
    "[data-slot=navigation-sidebar]",
  )
  if (!element) throw new Error("The navigation sidebar is not rendered")
  return within(element)
}

describe("the organisation band in the open navigation (STY-109 Design 1A)", () => {
  it.each<[Language, string, string]>([
    ["en", "Organisation", NAME_EN],
    ["cy", "Sefydliad", NAME_CY],
  ])("says whose workspace it is, in %s", (language, label, name) => {
    const navigation = renderBand({ language })

    expect(navigation.getByText(label)).toBeInTheDocument()
    expect(navigation.getByText(name)).toBeInTheDocument()
  })
})

describe("the organisation band in the folded rail (STY-109 D19)", () => {
  it("shows the DHCW monogram, and the full name for a screen reader and a tooltip", () => {
    const navigation = renderBand({ folded: true })

    expect(navigation.getByText("DHCW")).toHaveAttribute("aria-hidden", "true")
    const named = navigation.getByText(/^Organisation:/)
    expect(named).toHaveClass("sr-only")
    expect(named).toHaveTextContent(`Organisation: ${NAME_EN}`)
    // The open form's visible label and name are not there.
    expect(navigation.queryByText(NAME_EN)).not.toBeInTheDocument()
  })

  it("names the organisation in Welsh in the rail too", () => {
    const navigation = renderBand({ folded: true, language: "cy" })

    expect(navigation.getByText(/^Sefydliad:/)).toHaveTextContent(
      `Sefydliad: ${NAME_CY}`,
    )
  })

  it.each([
    ["a short slug", "nhs", "NHS"],
    ["a four-character slug", "dhcw", "DHCW"],
  ])("shows a monogram for %s", (_name, tenantSlug, monogram) => {
    const navigation = renderBand({ tenantSlug, folded: true })

    expect(navigation.getByText(monogram)).toBeInTheDocument()
  })

  it.each([
    ["longer than four characters", "digital"],
    ["hyphenated", "a-b"],
  ])(
    "shows no monogram for a slug %s, only an icon, the name still read out",
    (_name, tenantSlug) => {
      const navigation = renderBand({ tenantSlug, folded: true })

      expect(
        navigation.queryByText(tenantSlug.toUpperCase()),
      ).not.toBeInTheDocument()
      expect(navigation.getByText(/^Organisation:/)).toHaveTextContent(
        `Organisation: ${NAME_EN}`,
      )
    },
  )
})

describe("the organisation band in Sheets mode (STY-109 Design 1A)", () => {
  it("is not there", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    renderNavigationShell()

    await screen.findByRole("navigation", { name: "Roadmaps" })
    const navigation = sidebar()
    expect(navigation.queryByText("Organisation")).not.toBeInTheDocument()
    expect(navigation.queryByText(NAME_EN)).not.toBeInTheDocument()
  })
})
