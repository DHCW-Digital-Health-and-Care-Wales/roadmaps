import { render, screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import AlertDialogTestHarness from "./alert-dialog-test-harness.svelte"

describe("AlertDialogContent (STY-068 S8)", () => {
  it("has no close button: it is left by its own answers", async () => {
    render(AlertDialogTestHarness, { mode: "empty" })

    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    const dialog = screen.getByRole("alertdialog")
    await waitFor(() => {
      expect(dialog).toHaveFocus()
    })
  })

  it("focuses its first enabled visible button on open when initialFocus is omitted", async () => {
    render(AlertDialogTestHarness, { mode: "default-focus" })

    await userEvent.click(screen.getByRole("button", { name: "Ask" }))

    const dialog = await screen.findByRole("alertdialog", {
      name: "Discard changes?",
    })
    const discard = within(dialog).getByRole("button", {
      name: "Discard all changes",
    })
    await waitFor(() => {
      expect(discard).toHaveFocus()
    })
    expect(dialog).not.toHaveFocus()
  })

  it("supports initialFocus, block AlertDialogDescription, AlertDialogCancel and finalFocus", async () => {
    const onOpenChangeComplete = vi.fn()
    render(AlertDialogTestHarness, {
      mode: "full",
      onOpenChangeComplete,
    })

    const opener = screen.getByRole("button", { name: "Ask" })
    await userEvent.click(opener)

    const dialog = await screen.findByRole("alertdialog", {
      name: "Remove access?",
    })
    expect(dialog).toHaveAttribute("data-slot", "alert-dialog-content")
    expect(dialog).toHaveAttribute("data-open", "")
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2)

    const cancel = within(dialog).getByRole("button", { name: "Cancel" })
    expect(cancel).toHaveAttribute("data-slot", "alert-dialog-cancel")
    await waitFor(() => {
      expect(cancel).toHaveFocus()
    })

    await userEvent.click(cancel)
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(opener).toHaveFocus()
    await waitFor(() => {
      expect(onOpenChangeComplete).toHaveBeenCalledWith(false)
    })
  })

  it("stays open on Escape when controlled onOpenChange vetoes close", async () => {
    render(AlertDialogTestHarness, { mode: "full", vetoClose: true })

    await userEvent.click(screen.getByRole("button", { name: "Ask" }))
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument()

    await userEvent.keyboard("{Escape}")
    expect(screen.getByRole("alertdialog")).toBeInTheDocument()
  })
})
