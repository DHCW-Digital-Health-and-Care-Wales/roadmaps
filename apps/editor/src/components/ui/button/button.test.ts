import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import ButtonTestHarness from "./button-test-harness.svelte"

// Its look is deliberately not asserted as class names: `build/design-token-lint.ts` keeps
// its colours, radii and focus styles to the tokens, and no test holds its heights.
describe("Button", () => {
  it("stays focusable when disabled with focusableWhenDisabled, and ignores a click", async () => {
    const onClick = vi.fn()
    render(ButtonTestHarness, { mode: "soft-disabled", onClick })

    const button = screen.getByRole("button", { name: "Refresh" })
    expect(button).toHaveAttribute("data-disabled")
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(button).not.toHaveAttribute("disabled")
    button.focus()
    expect(button).toHaveFocus()
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it("ignores Enter, Space and form submission while disabled with focusableWhenDisabled", async () => {
    const onClick = vi.fn()
    const onSubmit = vi.fn()
    render(ButtonTestHarness, { mode: "form-submit", onClick, onSubmit })

    const button = screen.getByRole("button", { name: "Publish" })
    button.focus()
    expect(button).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await userEvent.keyboard(" ")
    await userEvent.click(button)

    expect(onClick).not.toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("uses native disabled without focusableWhenDisabled", async () => {
    const onClick = vi.fn()
    render(ButtonTestHarness, { mode: "native-disabled", onClick })

    const button = screen.getByRole("button", { name: "Save" })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute("data-disabled")
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it("defaults to type='button' and exposes bind:ref", () => {
    let captured: HTMLButtonElement | null = null
    render(ButtonTestHarness, {
      mode: "ref-default",
      onRef: (el: HTMLButtonElement | null) => {
        captured = el
      },
    })

    const button = screen.getByRole("button", { name: "Action" })
    expect(button).toHaveAttribute("type", "button")
    expect(button).toHaveAttribute("data-slot", "button")
    expect(captured).toBe(button)
  })
})
