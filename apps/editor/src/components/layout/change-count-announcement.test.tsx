import { act, render } from "@testing-library/react"
import { I18nextProvider } from "react-i18next"
import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import { ChangeCountAnnouncement } from "./change-count-announcement"
import type { NavigationChangeSummary } from "./navigation-change-summary"

function renderAnnouncement(
  initial: NavigationChangeSummary,
  language: "en" | "cy" = "en",
) {
  const i18n = createI18n({ language })
  const rendered = render(
    <I18nextProvider i18n={i18n}>
      <ChangeCountAnnouncement summary={initial} />
    </I18nextProvider>,
  )
  const region = () => {
    const node =
      rendered.container.querySelector<HTMLElement>("[aria-live=polite]")
    if (!node) throw new Error("Missing live region")
    return node
  }
  const update = (next: NavigationChangeSummary) => {
    rendered.rerender(
      <I18nextProvider i18n={i18n}>
        <ChangeCountAnnouncement summary={next} />
      </I18nextProvider>,
    )
  }
  return { region, update, i18n }
}

const editorSummary = (
  count: number | undefined,
  scope = "p-carys:dhcw",
): NavigationChangeSummary => ({
  count,
  countKey: "layout.navigation.changesEditor",
  menuKey: "layout.navigation.menuChangesEditor",
  scope,
})

const viewerSummary = (
  count: number | undefined,
  scope = "p-carys:dhcw",
): NavigationChangeSummary => ({
  count,
  countKey: "layout.navigation.changesViewer",
  menuKey: "layout.navigation.menuChangesViewer",
  scope,
})

describe("ChangeCountAnnouncement (STY-219 D6, D7)", () => {
  it("stays silent on the first confirmed count, announces only changes, and never reports unread as zero", () => {
    const { region, update } = renderAnnouncement(editorSummary(undefined))
    expect(region()).toBeEmptyDOMElement()

    // First confirmed count in this scope establishes the baseline without speaking on load.
    update(editorSummary(4))
    expect(region()).toBeEmptyDOMElement()

    // A later numeric change announces the new total.
    update(editorSummary(3))
    expect(region()).toHaveTextContent(
      "3 roadmaps with your private edits or unpublished draft changes",
    )

    // Going unread again within the same scope must not announce zero.
    update(editorSummary(undefined))
    expect(region()).toHaveTextContent(
      "3 roadmaps with your private edits or unpublished draft changes",
    )

    // A genuine confirmed drop to zero announces none left.
    update(editorSummary(0))
    expect(region()).toHaveTextContent(
      "No roadmaps with your private edits or unpublished draft changes",
    )

    // Rising from zero announces the new count.
    update(editorSummary(1))
    expect(region()).toHaveTextContent(
      "1 roadmap with your private edits or unpublished draft changes",
    )
  })

  it("does not re-announce when the count stays the same across wording or language changes", async () => {
    const { region, update, i18n } = renderAnnouncement(editorSummary(3))
    update(editorSummary(4))
    const initialSpan = region().querySelector("span")
    expect(initialSpan).toHaveTextContent(
      "4 roadmaps with your private edits or unpublished draft changes",
    )

    const mutations: MutationRecord[] = []
    const observer = new MutationObserver((records) => {
      mutations.push(...records)
    })
    observer.observe(region(), {
      childList: true,
      characterData: true,
      subtree: true,
    })

    // Wording key swaps (e.g. role change or reason swap) at the same count: silent.
    update(viewerSummary(4))
    // Language change at the same count: silent.
    await act(() => i18n.changeLanguage("cy"))

    observer.disconnect()
    expect(mutations).toEqual([])
    expect(region().querySelector("span")).toBe(initialSpan)

    // A later genuine numeric change announces in the active language.
    update(viewerSummary(2))
    expect(region()).toHaveTextContent(
      "2 fap trywydd â newidiadau drafft heb eu cyhoeddi",
    )
  })

  it("clears the previous scope's spoken total on organisation change and stays silent until the new scope changes", () => {
    const { region, update } = renderAnnouncement(
      editorSummary(3, "p-carys:dhcw"),
    )
    update(editorSummary(4, "p-carys:dhcw"))
    expect(region()).toHaveTextContent(
      "4 roadmaps with your private edits or unpublished draft changes",
    )

    // Switching to another organisation whose list is unread clears immediately.
    update(editorSummary(undefined, "p-carys:bcu"))
    expect(region()).toBeEmptyDOMElement()

    // First confirmed count for the new organisation sets the baseline silently.
    update(editorSummary(2, "p-carys:bcu"))
    expect(region()).toBeEmptyDOMElement()

    // A subsequent change inside the new organisation speaks its own total.
    update(editorSummary(1, "p-carys:bcu"))
    expect(region()).toHaveTextContent(
      "1 roadmap with your private edits or unpublished draft changes",
    )

    // Switching directly to a cached organisation clears the previous spoken total without
    // speaking the cached organisation's pre-existing count.
    update(editorSummary(3, "p-carys:cav"))
    expect(region()).toBeEmptyDOMElement()

    update(editorSummary(2, "p-carys:cav"))
    expect(region()).toHaveTextContent(
      "2 roadmaps with your private edits or unpublished draft changes",
    )
  })
})
