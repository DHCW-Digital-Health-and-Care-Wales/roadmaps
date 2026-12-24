import { fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useRef, useState } from "react"
import { describe, expect, it, vi } from "vitest"

import { DialogTitle } from "@/components/ui/dialog"
import { renderWithI18n } from "@/test/render-with-i18n"

import { SidePanel } from "./side-panel"

function renderPanel(
  props: { busy?: boolean; language?: "en" | "cy"; onClose?: () => void } = {},
) {
  const { busy, language, onClose = vi.fn() } = props
  renderWithI18n(
    <SidePanel
      open
      {...(busy !== undefined && { busy })}
      onClose={onClose}
      finalFocus={() => null}
    >
      <DialogTitle>A panel</DialogTitle>
      <input aria-label="First field" />
    </SidePanel>,
    { language },
  )
  return onClose
}

/** Focus moves a frame after the panel opens or closes; a key pressed before is lost. */
async function expectFocusOn(role: "button" | "textbox", name: string) {
  await waitFor(() => {
    expect(screen.getByRole(role, { name })).toHaveFocus()
  })
}

describe("SidePanel (STY-078 S4)", () => {
  it.each([
    ["en", "Close"],
    ["cy", "Cau"],
  ] as const)(
    "closes by its close button, named for the %s interface",
    async (language, name) => {
      const onClose = renderPanel({ language })

      await userEvent.click(screen.getByRole("button", { name }))

      expect(onClose).toHaveBeenCalledOnce()
    },
  )

  it("closes on Escape", async () => {
    const onClose = renderPanel()
    await expectFocusOn("textbox", "First field")

    await userEvent.keyboard("{Escape}")

    expect(onClose).toHaveBeenCalledOnce()
  })

  it("waits while a write is under way: its close button is disabled and Escape does nothing", async () => {
    const onClose = renderPanel({ busy: true })
    await expectFocusOn("textbox", "First field")

    await userEvent.keyboard("{Escape}")

    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("returns focus to the control it is given, though the click that opened it left that unfocused (DEF-008), and says once it has closed", async () => {
    const onOpenChangeComplete = vi.fn()
    function Page() {
      const [open, setOpen] = useState(false)
      const openerRef = useRef<HTMLButtonElement>(null)
      return (
        <>
          <button
            ref={openerRef}
            onClick={() => {
              setOpen(true)
            }}
          >
            Open
          </button>
          <SidePanel
            open={open}
            onClose={() => {
              setOpen(false)
            }}
            onOpenChangeComplete={onOpenChangeComplete}
            finalFocus={openerRef}
          >
            <DialogTitle>A panel</DialogTitle>
            <input aria-label="First field" />
          </SidePanel>
        </>
      )
    }
    renderWithI18n(<Page />)
    // Safari leaves a clicked button unfocused, as this does.
    fireEvent.click(screen.getByRole("button", { name: "Open" }))
    await expectFocusOn("textbox", "First field")

    await userEvent.keyboard("{Escape}")

    await expectFocusOn("button", "Open")
    expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false)
  })
})
