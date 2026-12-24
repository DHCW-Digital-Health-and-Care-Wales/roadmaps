import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { renderWithI18n } from "@/test/render-with-i18n"

import { LanguageTag } from "./language-tag"

describe("LanguageTag (STY-274)", () => {
  it("says nothing to assistive technology beside text that names the language", () => {
    const { container } = renderWithI18n(<LanguageTag language="cy" />)

    expect(screen.getByText("cy")).toHaveAttribute("aria-hidden", "true")
    expect(container.textContent).toBe("cy")
  })

  it.each([
    ["en", "cy", "Welsh"],
    ["cy", "en", "Saesneg"],
  ] as const)(
    "gives the language's name in %s when asked to",
    (interfaceLanguage, language, name) => {
      renderWithI18n(<LanguageTag language={language} named />, {
        language: interfaceLanguage,
      })

      expect(screen.getByText(name)).not.toHaveAttribute("aria-hidden")
    },
  )
})
