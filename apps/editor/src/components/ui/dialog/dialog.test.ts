import { fireEvent, render, screen, waitFor } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import DialogTestHarness from "./dialog-test-harness.svelte"

// That the close button is the last stop, so Tab from the last control wraps to it (S6),
// is held by the dialog tours of `tests/e2e/focus-indicator.spec.ts`.
describe("DialogContent's corner close button (STY-068)", () => {
  it("is a button named by the caller's label, its icon hidden from assistive technology (S4)", () => {
    render(DialogTestHarness, { mode: "basic-dialog", closeLabel: "Cau" })

    const close = screen.getByRole("button", { name: "Cau" })
    expect(close).toHaveAttribute("data-slot", "dialog-close-button")
    expect(close.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
  })

  it("closes the dialog", async () => {
    const onOpenChange = vi.fn()
    render(DialogTestHarness, {
      mode: "basic-dialog",
      closeLabel: "Close",
      onOpenChange,
    })

    await userEvent.click(screen.getByRole("button", { name: "Close" }))

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("is disabled while `closeDisabled` holds the dialog (S5)", () => {
    render(DialogTestHarness, {
      mode: "basic-dialog",
      closeLabel: "Close",
      closeDisabled: true,
    })

    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled()
  })

  it("is left out by `showCloseButton={false}`", () => {
    render(DialogTestHarness, {
      mode: "basic-dialog",
      closeLabel: "Close",
      showCloseButton: false,
    })

    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("sets data-slot, data-position and data-open on content and overlay", () => {
    render(DialogTestHarness, {
      mode: "basic-dialog",
      position: "right",
    })

    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveAttribute("data-slot", "dialog-content")
    expect(dialog).toHaveAttribute("data-position", "right")
    expect(dialog).toHaveAttribute("data-open", "")
    expect(dialog).not.toHaveAttribute("data-closed")

    const overlay = document.querySelector('[data-slot="dialog-overlay"]')
    expect(overlay).not.toBeNull()
    expect(overlay).toHaveAttribute("data-open", "")
  })
})

describe("a dialog's header, body and footer (STY-076)", () => {
  it("keeps the body and the footer in the form, so Done submits it, and the header outside it (S1)", () => {
    render(DialogTestHarness, { mode: "form-dialog" })

    const form = screen.getByRole("form", { name: "Form" })
    expect(form).toContainElement(
      screen.getByRole("textbox", { name: "Field" }),
    )
    expect(form).toContainElement(screen.getByRole("button", { name: "Done" }))
    expect(form).not.toContainElement(
      screen.getByRole("heading", { name: "Title" }),
    )
  })

  it("tabs from the body to the footer, then to the close button, in DOM order (S7)", async () => {
    render(DialogTestHarness, { mode: "form-dialog" })

    const order: string[] = []
    const field = screen.getByRole("textbox", { name: "Field" })
    field.focus()
    for (let step = 0; step < 2; step++) {
      await userEvent.tab()
      order.push(document.activeElement?.textContent.trim() ?? "")
    }

    expect(order).toEqual(["Done", "Close"])
  })
})

describe("a dialog's header that scrolls (CHO-026)", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** A dialog whose header's content is `scrollHeight` tall in a box of none. */
  function renderHeader(scrollHeight: number, titleId?: string) {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(
      function (this: Element) {
        return this.getAttribute("data-slot") === "dialog-header"
          ? scrollHeight
          : 0
      },
    )
    render(DialogTestHarness, { mode: "scrollable-header", titleId })
  }

  it.each([
    ["its own", undefined, expect.stringMatching(/.+/) as unknown as string],
    // A caller's id stays the title's, for whatever else it names (`FormDialog`).
    ["the caller's", "caller-title", "caller-title"],
  ])(
    "is a stop in the tab order, a region named by its title by %s id",
    async (_, titleId, expectedId) => {
      renderHeader(100, titleId)

      const region = await screen.findByRole("region", {
        name: "Remove “A long title”?",
      })
      expect(region).toHaveAttribute("data-slot", "dialog-header")
      expect(region).toHaveAttribute("tabindex", "0")
      expect(screen.getByRole("heading").id).toEqual(expectedId)
    },
  )

  it("is no stop and no region while its content fits", () => {
    renderHeader(0)

    expect(screen.queryByRole("region")).not.toBeInTheDocument()
    expect(
      screen.getByRole("dialog").querySelector('[data-slot="dialog-header"]'),
    ).not.toHaveAttribute("tabindex")
  })
})

describe("Dialog dismissal, focus return and completion callbacks", () => {
  it("stays open when controlled onOpenChange vetoes close on Escape without flashing closed", async () => {
    const onOpenChange = vi.fn()
    const onOpenChangeComplete = vi.fn()
    render(DialogTestHarness, {
      mode: "controlled-dialog",
      vetoClose: true,
      onOpenChange,
      onOpenChangeComplete,
    })

    const dialog = screen.getByRole("dialog")
    expect(dialog).toBeInTheDocument()
    expect(dialog).toHaveAttribute("data-open", "")
    await userEvent.keyboard("{Escape}")

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.getByRole("dialog")).toBe(dialog)
    expect(dialog).toHaveAttribute("data-open", "")
    expect(dialog).not.toHaveAttribute("data-closed")
    expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false)
  })

  it("supports two-way bind:open without onOpenChange", async () => {
    render(DialogTestHarness, { mode: "bindable-dialog" })

    expect(screen.getByTestId("bound-open")).toHaveTextContent("true")
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Close" }))

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(screen.getByTestId("bound-open")).toHaveTextContent("false")
  })

  it("ignores outside pointer clicks when disablePointerDismissal is set", async () => {
    const onOpenChange = vi.fn()
    render(DialogTestHarness, {
      mode: "controlled-dialog",
      disablePointerDismissal: true,
      onOpenChange,
    })

    const outside = screen.getByRole("button", {
      name: "Outside",
      hidden: true,
    })
    expect(outside.closest("[aria-hidden='true']")).not.toBeNull()
    await fireEvent.pointerDown(outside)
    await fireEvent.pointerUp(outside)

    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole("dialog")).toBeInTheDocument()
  })

  it("moves opening focus to its first field, returns focus to finalFocus and fires onOpenChangeComplete", async () => {
    const onOpenChangeComplete = vi.fn()
    render(DialogTestHarness, {
      mode: "focus-return-dialog",
      onOpenChangeComplete,
    })

    const opener = screen.getByRole("button", { name: "Open form" })
    await userEvent.click(opener)

    const input = await screen.findByRole("textbox", { name: "Name" })
    await waitFor(() => {
      expect(input).toHaveFocus()
    })

    const cancel = screen.getByRole("button", { name: "Cancel" })
    expect(cancel).toHaveAttribute("data-slot", "dialog-close")
    await userEvent.click(cancel)

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(opener).toHaveFocus()
    await waitFor(() => {
      expect(onOpenChangeComplete).toHaveBeenCalledWith(false)
    })
  })
})

describe("Dialog opening focus tabbable detection (firstTabbableIn)", () => {
  it("focuses the checked radio in a radio group instead of the first unchecked radio", async () => {
    render(DialogTestHarness, { mode: "focus-radio-checked" })

    const second = screen.getByRole("radio", { name: "Second" })
    await waitFor(() => {
      expect(second).toHaveFocus()
    })
  })

  it("focuses the first radio when no radio in the group is checked", async () => {
    render(DialogTestHarness, { mode: "focus-radio-unchecked" })

    const first = screen.getByRole("radio", { name: "First" })
    await waitFor(() => {
      expect(first).toHaveFocus()
    })
  })

  it("skips controls inside a disabled fieldset for the next enabled control", async () => {
    render(DialogTestHarness, { mode: "focus-fieldset-disabled" })

    const enabledField = screen.getByRole("textbox", { name: "Enabled field" })
    await waitFor(() => {
      expect(enabledField).toHaveFocus()
    })
  })

  it("skips controls inside an ancestor with display: none for the next visible control", async () => {
    render(DialogTestHarness, { mode: "focus-ancestor-hidden" })

    const visibleField = screen.getByRole("textbox", { name: "Visible field" })
    await waitFor(() => {
      expect(visibleField).toHaveFocus()
    })
  })
})
