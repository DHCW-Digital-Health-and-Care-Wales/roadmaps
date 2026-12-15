import { render, screen } from "@testing-library/svelte"
import { describe, expect, it } from "vitest"

import type { AuthMode } from "@/domain/auth/auth-client"
import AuthTestHost from "@/features/auth/testing/auth-test-host.svelte"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"

import { marked } from "../testing/marked"
import FamilyOutcomeNotice from "./family-outcome-notice.svelte"

function renderNotice(
  kind: "added" | "changed" | "changedPublic",
  language: Language,
  mode: AuthMode,
) {
  render(AuthTestHost, {
    client: createFakeAuthClient(connected, { mode }),
    language,
    component: FamilyOutcomeNotice,
    componentProps: {
      notice: { kind, name: "Single Record" },
      onDismiss: () => undefined,
    },
  })
  return screen.getByRole("status")
}

describe("FamilyOutcomeNotice (DEF-033 S1, DEF-058 S1)", () => {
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
})
