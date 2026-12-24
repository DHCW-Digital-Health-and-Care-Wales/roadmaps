import { screen } from "@testing-library/react"
import { createRef } from "react"
import { describe, expect, it, vi } from "vitest"

import type { AuthMode } from "@/domain/auth/auth-client"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { AuthProvider } from "@/features/auth/auth-provider"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"
import { renderWithI18n } from "@/test/render-with-i18n"

import { marked } from "../testing/marked"
import { ListLimitReached, ListOutcomeNotice } from "./list-notices"

function renderNotice(
  kind: "added" | "changed" | "changedPublic",
  language: Language,
  mode: AuthMode,
  name: LocalisedText,
) {
  renderWithI18n(
    <AuthProvider client={createFakeAuthClient(connected, { mode })}>
      <ListOutcomeNotice
        ref={createRef()}
        notice={{ kind, name }}
        onDismiss={() => undefined}
      />
    </AuthProvider>,
    { language },
  )
  return screen.getByRole("status")
}

const PAIRED = { en: "Single Record", cy: "Cofnod Sengl" }
const ENGLISH_ONLY = { en: "Single Record", cy: "" }

// Since STY-274 a notice names the entry in the interface's language, where DEF-033's
// always gave its English: only English shown for want of Welsh is still marked.
describe("ListOutcomeNotice (DEF-033 S1, DEF-058 S1, STY-274)", () => {
  it.each<
    [
      "added" | "changed" | "changedPublic",
      Language,
      AuthMode,
      LocalisedText,
      string,
      string[],
    ]
  >([
    [
      "added",
      "cy",
      "sheets",
      ENGLISH_ONLY,
      "Single Record",
      ["en: Single Record"],
    ],
    ["changed", "cy", "sheets", PAIRED, "Cofnod Sengl", []],
    ["changedPublic", "cy", "sheets", PAIRED, "Cofnod Sengl", []],
    [
      "changedPublic",
      "cy",
      "api",
      ENGLISH_ONLY,
      "Single Record",
      ["en: Single Record"],
    ],
    ["added", "en", "sheets", PAIRED, "Single Record", []],
  ])(
    "names the entry in the interface's language, %s in %s (%s mode)",
    (kind, language, mode, name, shown, expected) => {
      const notice = renderNotice(kind, language, mode, name)

      expect(notice).toHaveTextContent(shown)
      expect(marked(notice)).toEqual(expected)
    },
  )
})

describe("a form's notice (STY-246 S1)", () => {
  it("is scrolled into view as it appears, above a form scrolled to its save button", () => {
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView")
    renderWithI18n(
      <ListLimitReached
        title="Full"
        description="Ask for more."
        onDismiss={() => undefined}
      />,
    )

    expect(scroll.mock.contexts).toEqual([screen.getByRole("alert")])
    scroll.mockRestore()
  })
})
