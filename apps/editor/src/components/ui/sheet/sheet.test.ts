import { render, screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import SheetTestHarness from "./sheet-test-harness.svelte"

describe("Sheet with createSheetHandle", () => {
  it("opens from detached triggers, reports onOpenChange and returns focus to whichever trigger opened it", async () => {
    const onOpenChange = vi.fn()
    render(SheetTestHarness, { onOpenChange })

    const stickyButton = screen.getByRole("button", { name: "Sticky menu" })
    expect(stickyButton).toHaveAttribute("data-slot", "sheet-trigger")
    await userEvent.click(stickyButton)
    expect(onOpenChange).toHaveBeenCalledWith(true)

    const drawer = await screen.findByRole("dialog", { name: "Menu" })
    expect(drawer).toHaveAttribute("data-slot", "sheet-content")
    expect(drawer).toHaveAttribute("data-open", "")

    await userEvent.click(
      within(drawer).getByRole("button", { name: "Close menu" }),
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(stickyButton).toHaveFocus()
  })

  it("restores focus to the opening trigger on unmount when focus drops to body while closing", async () => {
    const { rerender } = render(SheetTestHarness, { mountSheet: true })

    const headerButton = screen.getByRole("button", { name: "Header menu" })
    await userEvent.click(headerButton)

    const drawer = await screen.findByRole("dialog", { name: "Menu" })
    const closeButton = within(drawer).getByRole("button", {
      name: "Close menu",
    })
    closeButton.focus()
    // Simulate focus dropping to body right before the closing sheet unmounts.
    closeButton.blur()
    expect(document.activeElement).toBe(document.body)

    await rerender({ mountSheet: false })
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(headerButton).toHaveFocus()
  })

  it("skips returning focus when finalFocus resolves to false", async () => {
    render(SheetTestHarness, { skipFinalFocus: true })

    const headerButton = screen.getByRole("button", { name: "Header menu" })
    await userEvent.click(headerButton)

    const drawer = await screen.findByRole("dialog", { name: "Menu" })
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Close menu" }),
    )
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(headerButton).not.toHaveFocus()
  })
})
