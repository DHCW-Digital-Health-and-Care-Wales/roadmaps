import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { renderWithI18n } from "@/test/render-with-i18n"

import { SignInAgainLink } from "./sign-in-again-link"

describe("SignInAgainLink (STY-109 D11)", () => {
  it("opens sign-in in a new tab, coming back to the signed-in page, and says so", () => {
    renderWithI18n(<SignInAgainLink />)

    const link = screen.getByRole("link", {
      name: "Sign in again (opens in a new tab)",
    })
    expect(link).toHaveAttribute(
      "href",
      "#/sign-in?returnTo=%2Fauth%2Fsigned-in",
    )
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noopener")
  })

  it("takes a button's look, unless a menu item brings its own", () => {
    const { rerender } = renderWithI18n(<SignInAgainLink />)
    expect(screen.getByRole("link")).toHaveAttribute(
      "class",
      expect.stringContaining("bg-primary"),
    )

    rerender(<SignInAgainLink variant={null} className="own" />)
    expect(screen.getByRole("link")).toHaveAttribute("class", "own")
  })

  it("is in Welsh", () => {
    renderWithI18n(<SignInAgainLink />, { language: "cy" })

    expect(
      screen.getByRole("link", { name: /^Mewngofnodi eto/ }),
    ).toBeInTheDocument()
  })
})
