import { screen } from "@testing-library/react"
import { createRef } from "react"
import { describe, expect, it } from "vitest"

import type { AuthMode } from "@/domain/auth/auth-client"
import { AuthProvider } from "@/features/auth/auth-provider"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"
import { renderWithI18n } from "@/test/render-with-i18n"

import { marked } from "../testing/marked"
import { FamilyOutcomeNotice } from "./family-outcome-notice"

function renderNotice(
  kind: "added" | "changed" | "changedPublic",
  language: Language,
  mode: AuthMode = "sheets",
) {
  renderWithI18n(
    <AuthProvider client={createFakeAuthClient(connected, { mode })}>
      <FamilyOutcomeNotice
        ref={createRef()}
        notice={{ kind, name: "Single Record" }}
        onDismiss={() => undefined}
      />
    </AuthProvider>,
    { language },
  )
  return screen.getByRole("status")
}

describe("FamilyOutcomeNotice (DEF-033 S1, DEF-058 S1–S2)", () => {
  it.each<
    ["added" | "changed" | "changedPublic", Language, AuthMode, string[]]
  >([
    ["added", "cy", "sheets", ["en: Single Record"]],
    ["changed", "cy", "sheets", ["en: Single Record"]],
    ["changedPublic", "cy", "sheets", ["en: Single Record"]],
    ["changedPublic", "cy", "api", ["en: Single Record"]],
    ["added", "en", "sheets", []],
  ])(
    "marks the family's English name, %s in %s (%s mode)",
    (kind, language, mode, expected) => {
      const notice = renderNotice(kind, language, mode)

      expect(notice).toHaveTextContent("Single Record")
      expect(marked(notice)).toEqual(expected)
    },
  )

  it.each<[AuthMode, string]>([
    [
      "api",
      "Single Record changed. The public site shows it after its next update.",
    ],
    [
      "sheets",
      "Single Record changed. The public site shows it after its next nightly update.",
    ],
  ])("words changedPublic timing for %s mode", (mode, expected) => {
    expect(renderNotice("changedPublic", "en", mode)).toHaveTextContent(
      expected,
    )
  })
})
