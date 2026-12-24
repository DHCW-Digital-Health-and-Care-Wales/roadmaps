import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { SidePanel } from "@/components/layout/side-panel"
import { DialogTitle } from "@/components/ui/dialog"
import type { Language } from "@/i18n"
import { renderWithI18n } from "@/test/render-with-i18n"

import { marked } from "../testing/marked"
import { FamilyConflictReview } from "./family-conflict-review"

/** The review of a name and a colour in conflict. */
function renderReview(language: Language, bilingual: boolean) {
  renderWithI18n(
    <SidePanel open onClose={() => undefined} finalFocus={() => null}>
      <DialogTitle>Change</DialogTitle>
      <FamilyConflictReview
        bilingual={bilingual}
        conflicts={[
          {
            field: "name",
            base: { en: "Single Record", cy: "" },
            pending: { en: "Shared Record", cy: "" },
            current: { en: "One Record", cy: "Un Cofnod" },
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
  return screen.getByRole("alert")
}

describe("FamilyConflictReview (DEF-033 S1)", () => {
  it.each<[Language, string[]]>([
    ["cy", ["en: Shared Record", "en: One Record"]],
    ["en", []],
  ])(
    "marks the English names and no colour, in %s, and says nothing of Welsh in Google Sheets mode",
    (language, expected) => {
      const review = renderReview(language, false)

      expect(marked(review)).toEqual(expected)
      expect(review).not.toHaveTextContent("Un Cofnod")
    },
  )

  it("gives each side's name in both languages, each named, in API mode (STY-274 S2)", () => {
    const review = renderReview("en", true)

    const values = [...review.querySelectorAll("dd")].map((value) => {
      // The tags' codes are hidden from assistive technology, which reads their names.
      const read = value.cloneNode(true) as HTMLElement
      for (const hidden of read.querySelectorAll("[aria-hidden]")) {
        hidden.remove()
      }
      return read.textContent
    })
    expect(values).toEqual([
      "EnglishShared RecordWelshNone",
      "EnglishOne RecordWelshUn Cofnod",
      "#111111",
      "#222222",
    ])
    expect(marked(review)).toEqual(["cy: Un Cofnod"])
    expect(
      screen.getAllByRole("button", { name: "Keep mine Name" }),
    ).toHaveLength(1)
  })
})
