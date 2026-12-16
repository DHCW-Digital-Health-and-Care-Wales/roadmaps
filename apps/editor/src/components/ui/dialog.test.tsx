import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
} from "./alert-dialog"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from "./dialog"

// That the close button is the last stop, so Tab from the last control wraps to it (S6),
// is held by the dialog tours of `tests/e2e/focus-indicator.spec.ts`.
describe("DialogContent's corner close button (STY-068)", () => {
  it("is a button named by the caller's label, its icon hidden from assistive technology (S4)", () => {
    render(
      <Dialog open>
        <DialogContent closeLabel="Cau">
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>,
    )

    const close = screen.getByRole("button", { name: "Cau" })
    expect(close.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
  })

  it("closes the dialog", async () => {
    const onOpenChange = vi.fn()
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent closeLabel="Close">
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>,
    )

    await userEvent.click(screen.getByRole("button", { name: "Close" }))

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything())
  })

  it("is disabled while `closeDisabled` holds the dialog (S5)", () => {
    render(
      <Dialog open>
        <DialogContent closeLabel="Close" closeDisabled>
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>,
    )

    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled()
  })

  it("is left out by `showCloseButton={false}`", () => {
    render(
      <Dialog open>
        <DialogContent closeLabel="Close" showCloseButton={false}>
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>,
    )

    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })
})

describe("a dialog's header, body and footer (STY-076)", () => {
  it("keeps the body and the footer in the form, so Done submits it, and the header outside it (S1)", () => {
    render(
      <Dialog open>
        <DialogContent closeLabel="Close">
          <DialogHeader>
            <DialogTitle>Title</DialogTitle>
          </DialogHeader>
          <DialogForm aria-label="Form">
            <DialogBody>
              <input aria-label="Field" />
            </DialogBody>
            <DialogFooter>
              <button type="submit">Done</button>
            </DialogFooter>
          </DialogForm>
        </DialogContent>
      </Dialog>,
    )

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
    render(
      <Dialog open>
        <DialogContent closeLabel="Close" initialFocus={false}>
          <DialogHeader>
            <DialogTitle>Title</DialogTitle>
          </DialogHeader>
          <DialogForm aria-label="Form">
            <DialogBody>
              <input aria-label="Field" />
            </DialogBody>
            <DialogFooter>
              <button type="submit">Done</button>
            </DialogFooter>
          </DialogForm>
        </DialogContent>
      </Dialog>,
    )

    const order: string[] = []
    const field = screen.getByRole("textbox", { name: "Field" })
    field.focus()
    for (let step = 0; step < 2; step++) {
      await userEvent.tab()
      order.push(document.activeElement?.textContent ?? "")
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
    render(
      <Dialog open>
        <DialogContent closeLabel="Close">
          {/* jsdom applies no stylesheet: the pinned header's own overflow. */}
          <DialogHeader style={{ overflowY: "auto" }}>
            <DialogTitle id={titleId}>Remove “A long title”?</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    )
  }

  it.each([
    ["its own", undefined, expect.stringMatching(/.+/)],
    // A caller's id stays the title's, for whatever else it names (`FormDialog`).
    ["the caller's", "caller-title", "caller-title"],
  ])(
    "is a stop in the tab order, a region named by its title by %s id",
    (_, titleId, expectedId) => {
      renderHeader(100, titleId)

      const region = screen.getByRole("region", {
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

describe("AlertDialogContent (STY-068 S8, CHO-024)", () => {
  it("has no close button by default: it is left by its own answers", () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>Question?</AlertDialogTitle>
        </AlertDialogContent>
      </AlertDialog>,
    )

    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("draws the shared corner close button when `closeLabel` is set and closes the dialog", async () => {
    const onOpenChange = vi.fn()
    render(
      <AlertDialog open onOpenChange={onOpenChange}>
        <AlertDialogContent closeLabel="Cau">
          <AlertDialogTitle>Warning</AlertDialogTitle>
        </AlertDialogContent>
      </AlertDialog>,
    )

    const close = screen.getByRole("button", { name: "Cau" })
    expect(close.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    await userEvent.click(close)
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything())
  })
})
