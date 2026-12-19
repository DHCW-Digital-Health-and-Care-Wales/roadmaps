import { act, render } from "@testing-library/react"
import { I18nextProvider } from "react-i18next"
import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import { UnpublishedAnnouncement } from "./unpublished-announcement"
import type { NavigationChangeSummary } from "./unpublished-roadmaps-context"

function liveRegion(): HTMLElement {
  const region = document.querySelector<HTMLElement>("[aria-live=polite]")
  if (!region) throw new Error("Expected polite live region")
  return region
}

function renderAnnouncement(summary: NavigationChangeSummary) {
  const i18n = createI18n({ language: "en" })
  const view = render(
    <I18nextProvider i18n={i18n}>
      <UnpublishedAnnouncement summary={summary} />
    </I18nextProvider>,
  )
  return {
    i18n,
    rerender: (next: NavigationChangeSummary) => {
      view.rerender(
        <I18nextProvider i18n={i18n}>
          <UnpublishedAnnouncement summary={next} />
        </I18nextProvider>,
      )
    },
  }
}

describe("UnpublishedAnnouncement (STY-219 D6, D7)", () => {
  it("stays empty while unread or initially zero, and never reports an unread list as zero", () => {
    const { rerender } = renderAnnouncement({
      count: undefined,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:dhcw",
    })
    expect(liveRegion()).toBeEmptyDOMElement()

    rerender({
      count: 0,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:dhcw",
    })
    expect(liveRegion()).toBeEmptyDOMElement()

    rerender({
      count: 4,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:dhcw",
    })
    expect(liveRegion()).toHaveTextContent(
      "4 roadmaps with your private edits or unpublished draft changes",
    )

    // Going back to unread in the same scope does not report zero.
    rerender({
      count: undefined,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:dhcw",
    })
    expect(liveRegion()).toHaveTextContent(
      "4 roadmaps with your private edits or unpublished draft changes",
    )
  })

  it("announces only a changed number, not a wording swap or language change at the same count (S4, D6)", async () => {
    const { i18n, rerender } = renderAnnouncement({
      count: 4,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:dhcw",
    })
    const initialSpan = liveRegion().querySelector("span")
    expect(initialSpan).toHaveTextContent(
      "4 roadmaps with your private edits or unpublished draft changes",
    )

    // Switching wording key at the same count does not re-announce.
    rerender({
      count: 4,
      countKey: "layout.navigation.changesViewer",
      menuKey: "layout.navigation.menuChangesViewer",
      scope: "carys:dhcw",
    })
    expect(liveRegion().querySelector("span")).toBe(initialSpan)
    expect(liveRegion()).toHaveTextContent(
      "4 roadmaps with your private edits or unpublished draft changes",
    )

    // Switching language at the same count does not re-announce.
    await act(async () => {
      await i18n.changeLanguage("cy")
    })
    expect(liveRegion().querySelector("span")).toBe(initialSpan)

    // Dropping to 3 announces in the active language and wording.
    rerender({
      count: 3,
      countKey: "layout.navigation.changesViewer",
      menuKey: "layout.navigation.menuChangesViewer",
      scope: "carys:dhcw",
    })
    expect(liveRegion().querySelector("span")).not.toBe(initialSpan)
    expect(liveRegion()).toHaveTextContent(
      "3 map trywydd â newidiadau drafft heb eu cyhoeddi",
    )
  })

  it("announces zero once when a confirmed count drops to zero, and clears immediately on scope change (S6, D7)", () => {
    const { rerender } = renderAnnouncement({
      count: 2,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:dhcw",
    })
    expect(liveRegion()).toHaveTextContent(
      "2 roadmaps with your private edits or unpublished draft changes",
    )

    rerender({
      count: 0,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:dhcw",
    })
    expect(liveRegion()).toHaveTextContent(
      "No roadmaps with your private edits or unpublished draft changes",
    )

    // Switching organisation to an unread or zero list clears immediately with no leak.
    rerender({
      count: 3,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:dhcw",
    })
    expect(liveRegion()).toHaveTextContent(
      "3 roadmaps with your private edits or unpublished draft changes",
    )

    rerender({
      count: undefined,
      countKey: "layout.navigation.changesEditor",
      menuKey: "layout.navigation.menuChangesEditor",
      scope: "carys:cwm-aur",
    })
    expect(liveRegion()).toBeEmptyDOMElement()

    // Switching to an organisation that already has a confirmed count > 0 announces its own total.
    rerender({
      count: 1,
      countKey: "layout.navigation.changesViewer",
      menuKey: "layout.navigation.menuChangesViewer",
      scope: "huw:cwm-aur",
    })
    expect(liveRegion()).toHaveTextContent(
      "1 roadmap with unpublished draft changes",
    )
  })
})
