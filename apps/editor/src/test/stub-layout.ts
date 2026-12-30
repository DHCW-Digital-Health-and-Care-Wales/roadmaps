import { act } from "@testing-library/react"
import { onTestFinished, vi } from "vitest"

import { deferred } from "./deferred"

/** jsdom watches no sizes and loads no fonts: stand-ins the test drives, until it ends. */
export function stubLayout() {
  const resized: ((entries: []) => void)[] = []
  const disconnect = vi.fn()
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(onResize: (entries: []) => void) {
        resized.push(onResize)
      }
      observe() {
        // The test reports sizes itself, through `resize`.
      }
      disconnect = disconnect
    },
  )
  const { promise: ready, resolve } = deferred<undefined>()
  Object.defineProperty(document, "fonts", {
    value: { ready },
    configurable: true,
  })
  onTestFinished(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(document, "fonts")
  })
  return {
    resize: () => {
      for (const onResize of resized) onResize([])
    },
    fontsReady: async () => {
      resolve(undefined)
      await ready
    },
    disconnect,
  }
}

/**
 * Makes everything in the window `px` wide inside, for a page that measures its own room,
 * and returns what does so again, until the test ends. The window has no scrollbar.
 */
export function giveRoom(px: number): (px: number) => void {
  const { resize } = stubLayout()
  let room = px
  const clientWidth = vi
    .spyOn(Element.prototype, "clientWidth", "get")
    .mockImplementation(function (this: Element) {
      return this === document.documentElement ? window.innerWidth : room
    })
  onTestFinished(() => {
    clientWidth.mockRestore()
  })
  return (next) => {
    room = next
    act(resize)
  }
}
