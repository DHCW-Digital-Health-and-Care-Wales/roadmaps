import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { SidePanel } from "@/components/layout/side-panel"
import { DialogTitle } from "@/components/ui/dialog"
import type { Language } from "@/i18n"
import { renderWithI18n } from "@/test/render-with-i18n"

import { marked } from "../testing/marked"
import { FamilyConflictReview } from "./family-conflict-review"

describe("FamilyConflictReview (DEF-033 S1)", () => {
  it.each<[Language, string[]]>([
    ["cy", ["en: Shared Record", "en: One Record"]],
    ["en", []],
  ])("marks the English names and no colour, in %s", (language, expected) => {
    renderWithI18n(
      <SidePanel open onClose={() => undefined} finalFocus={() => null}>
        <DialogTitle>Change</DialogTitle>
        <FamilyConflictReview
          conflicts={[
            {
              field: "name",
              base: "Single Record",
              pending: "Shared Record",
              current: "One Record",
              currentCy: "Un Cofnod",
            },
            {
              field: "colour",
              base: "#000000",
              pending: "#111111",
              current: "#222222",
            },
          ]}
          onKeepMine={() => undefined}
          onUseTheirs={() => undefined}
        />
      </SidePanel>,
      { language },
    )

    expect(marked(screen.getByRole("alert"))).toEqual(expected)
  })
})
