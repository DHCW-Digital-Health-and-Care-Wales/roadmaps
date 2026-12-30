import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useRef } from "react"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import { stubLayout } from "@/test/stub-layout"

import { useFocusInSight } from "./use-focus-in-sight"

const SCREEN = 600

/** A popup as tall as the screen allows, with Cancel at the foot of what it says. */
function Confirmation() {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const { watch, initialFocus } = useFocusInSight(headingRef, cancelRef)
  return (
    <>
      <button onClick={initialFocus}>Open</button>
      <div ref={watch} data-testid="popup">
        <h2 ref={headingRef} tabIndex={-1}>
          Publish?
        </h2>
        <button>Publish</button>
        <button ref={cancelRef}>Cancel</button>
      </div>
    </>
  )
}

/** Lays the popup out with Cancel ending `cancelAt` pixels down. */
function layOut(cancelAt: number) {
  const until = (bottom: number) => () => new DOMRect(0, 0, 100, bottom)
  screen.getByTestId("popup").getBoundingClientRect = until(SCREEN)
  screen.getByText("Cancel").getBoundingClientRect = until(cancelAt)
}

const FITS = SCREEN - 50
const CUT = SCREEN + 50

async function open(cancelAt: number) {
  const user = userEvent.setup()
  const { resize } = stubLayout()
  render(<Confirmation />)
  layOut(cancelAt)
  const focus = vi.spyOn(HTMLElement.prototype, "focus")
  onTestFinished(() => {
    focus.mockRestore()
  })
  await user.click(screen.getByText("Open"))
  const change = (at: number) => {
    layOut(at)
    act(resize)
  }
  return { user, focus, change }
}

describe("useFocusInSight (STY-304 S2)", () => {
  it.each([
    ["Cancel", FITS],
    ["Publish?", CUT],
  ])("starts on %s without scrolling to it", async (name, cancelAt) => {
    const { focus } = await open(cancelAt)
    expect(screen.getByText(name)).toHaveFocus()
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true })
  })

  it("follows a notice that comes and goes", async () => {
    const { change } = await open(FITS)
    change(CUT)
    expect(screen.getByText("Publish?")).toHaveFocus()
    change(FITS)
    expect(screen.getByText("Cancel")).toHaveFocus()
  })

  it("leaves focus the person has moved", async () => {
    const { user, change } = await open(CUT)
    await user.tab()
    change(FITS)
    expect(screen.getByText("Publish")).toHaveFocus()
  })

  it("leaves focus once the person has scrolled", async () => {
    const { change } = await open(FITS)
    screen.getByTestId("popup").scrollTop = 20
    change(CUT)
    expect(screen.getByText("Cancel")).toHaveFocus()
  })
})
