import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

import { SplitButton } from "./split-button"

describe("SplitButton", () => {
  it("renders both halves inside a named group and activates each independently", async () => {
    const user = userEvent.setup()
    const onPrimary = vi.fn()
    const onSecondary = vi.fn()

    render(
      <SplitButton
        groupLabel="Save options"
        menuLabel="More save options"
        onClick={onPrimary}
        menu={
          <DropdownMenuItem onClick={onSecondary}>
            Save and publish…
          </DropdownMenuItem>
        }
      >
        Save to shared draft
      </SplitButton>,
    )

    expect(
      screen.getByRole("group", { name: "Save options" }),
    ).toBeInTheDocument()

    const primary = screen.getByRole("button", { name: "Save to shared draft" })
    const caret = screen.getByRole("button", { name: "More save options" })
    expect(caret).toHaveAttribute("aria-haspopup", "menu")

    await user.click(primary)
    expect(onPrimary).toHaveBeenCalledTimes(1)
    expect(onSecondary).not.toHaveBeenCalled()

    await user.click(caret)
    const item = await screen.findByRole("menuitem", {
      name: "Save and publish…",
    })
    await user.click(item)
    expect(onSecondary).toHaveBeenCalledTimes(1)
    expect(onPrimary).toHaveBeenCalledTimes(1)
  })

  it("collapses to a plain Button with no group wrapper when menu is omitted", async () => {
    const user = userEvent.setup()
    const onPrimary = vi.fn()

    render(
      <SplitButton
        groupLabel="Save options"
        menuLabel="More save options"
        onClick={onPrimary}
      >
        Save to shared draft
      </SplitButton>,
    )

    expect(screen.queryByRole("group")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "More save options" }),
    ).not.toBeInTheDocument()

    await user.click(
      screen.getByRole("button", { name: "Save to shared draft" }),
    )
    expect(onPrimary).toHaveBeenCalledTimes(1)
  })

  it("drives both halves and the separator with one disabled/focusableWhenDisabled state", async () => {
    const user = userEvent.setup()
    const onPrimary = vi.fn()
    const onSecondary = vi.fn()

    const { container } = render(
      <SplitButton
        groupLabel="Save options"
        menuLabel="More save options"
        disabled
        focusableWhenDisabled
        onClick={onPrimary}
        menu={
          <DropdownMenuItem onClick={onSecondary}>
            Save and publish…
          </DropdownMenuItem>
        }
      >
        Save to shared draft
      </SplitButton>,
    )

    const primary = screen.getByRole("button", { name: "Save to shared draft" })
    const caret = screen.getByRole("button", { name: "More save options" })
    const separator = container.querySelector(
      "[data-slot='button-group-separator']",
    )

    expect(primary).toHaveAttribute("aria-disabled", "true")
    expect(primary).toHaveAttribute("data-disabled")
    expect(caret).toHaveAttribute("aria-disabled", "true")
    expect(caret).toHaveAttribute("data-disabled")
    expect(separator).toHaveAttribute("data-disabled")

    primary.focus()
    expect(primary).toHaveFocus()
    caret.focus()
    expect(caret).toHaveFocus()

    await user.click(primary)
    await user.click(caret)
    expect(onPrimary).not.toHaveBeenCalled()
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument()
  })

  it("closes an open menu when disabled turns true and stays closed on re-enable", async () => {
    const user = userEvent.setup()
    const menu = <DropdownMenuItem>Save and publish…</DropdownMenuItem>

    const { rerender } = render(
      <SplitButton
        groupLabel="Save options"
        menuLabel="More save options"
        side="bottom"
        menu={menu}
      >
        Save to shared draft
      </SplitButton>,
    )

    await user.click(screen.getByRole("button", { name: "More save options" }))
    expect(
      await screen.findByRole("menuitem", { name: "Save and publish…" }),
    ).toBeInTheDocument()

    rerender(
      <SplitButton
        groupLabel="Save options"
        menuLabel="More save options"
        side="bottom"
        disabled
        focusableWhenDisabled
        menu={menu}
      >
        Save to shared draft
      </SplitButton>,
    )
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument()

    rerender(
      <SplitButton
        groupLabel="Save options"
        menuLabel="More save options"
        side="bottom"
        menu={menu}
      >
        Save to shared draft
      </SplitButton>,
    )
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument()
  })
})
