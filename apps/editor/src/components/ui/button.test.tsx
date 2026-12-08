import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { Button } from "./button"

// How each size and variant looks is the design tokens' (`build/design-token-lint.ts`,
// `src/styles/contrast.test.ts`), not a class name asserted here.
describe("Button", () => {
  it("stays focusable when disabled with focusableWhenDisabled, and ignores a click", async () => {
    const onClick = vi.fn()
    render(
      <Button
        variant="secondary"
        disabled
        focusableWhenDisabled
        onClick={onClick}
      >
        Refresh
      </Button>,
    )

    const button = screen.getByRole("button", { name: "Refresh" })
    expect(button).toHaveAttribute("data-disabled")
    button.focus()
    expect(button).toHaveFocus()
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })
})
