import { render } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { ScrollableRegionProps } from "./index"
import ScrollableRegionHarness from "./scrollable-region-harness.svelte"

/**
 * jsdom lays nothing out and watches no sizes: a box on the page that scrolls, whose
 * sizes the test sets. (jsdom computes no style for an element off the page.)
 */
function scrollBox() {
  const element = document.body.appendChild(document.createElement("div"))
  Object.assign(element.style, { overflowX: "auto", overflowY: "auto" })
  const size = { scrollHeight: 100, clientHeight: 100, scrollWidth: 100 }
  for (const [name, read] of [
    ["scrollHeight", () => size.scrollHeight],
    ["clientHeight", () => size.clientHeight],
    ["scrollWidth", () => size.scrollWidth],
    ["clientWidth", () => 100],
  ] as const) {
    Object.defineProperty(element, name, { get: read })
  }
  return { element, size }
}

/** A stand-in `ResizeObserver` the test drives: what it observes, and its callback. */
function stubResizeObserver() {
  const observed = new Set<Element>()
  let callback = () => {
    // Replaced as the observer is made.
  }
  const disconnect = () => {
    observed.clear()
  }
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(onResize: () => void) {
        callback = onResize
      }
      observe(target: Element) {
        observed.add(target)
      }
      disconnect = disconnect
    },
  )
  return {
    observed,
    resize: () => {
      flushSync(callback)
    },
  }
}

function renderRegion(element: HTMLElement) {
  const result: { current: ScrollableRegionProps | undefined } = {
    current: undefined,
  }
  const mounted = render(ScrollableRegionHarness, {
    element,
    onRead: (value: ScrollableRegionProps | undefined) => {
      result.current = value
    },
  })
  return { result, unmount: mounted.unmount }
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe("useScrollableRegionFocus (CHO-026)", () => {
  it.each([
    ["fits", { scrollHeight: 100, scrollWidth: 100 }, undefined],
    [
      "is taller than its box",
      { scrollHeight: 101, scrollWidth: 100 },
      { tabindex: 0, role: "region" },
    ],
    [
      "is wider than its box",
      { scrollHeight: 100, scrollWidth: 101 },
      { tabindex: 0, role: "region" },
    ],
  ])("where the content %s, as it is first drawn: %o", (_, sizes, expected) => {
    stubResizeObserver()
    const { element, size } = scrollBox()
    Object.assign(size, sizes)

    const { result } = renderRegion(element)

    expect(result.current).toEqual(expected)
  })

  it.each(["visible", "hidden"])(
    "makes no stop where content overflows a box that does not scroll (`overflow: %s`)",
    (overflow) => {
      stubResizeObserver()
      const { element, size } = scrollBox()
      Object.assign(element.style, { overflowX: overflow, overflowY: overflow })
      Object.assign(size, { scrollHeight: 150, scrollWidth: 150 })

      const { result } = renderRegion(element)

      expect(result.current).toBeUndefined()
    },
  )

  it("follows the box as it resizes, back to no stop once the content fits", () => {
    const observer = stubResizeObserver()
    const { element, size } = scrollBox()
    const { result } = renderRegion(element)

    size.scrollHeight = 150
    observer.resize()
    expect(result.current).toEqual({ tabindex: 0, role: "region" })

    size.scrollHeight = 100
    observer.resize()
    expect(result.current).toBeUndefined()
  })

  it("watches each child's size, a child added later too, and reads again as children change", async () => {
    const observer = stubResizeObserver()
    const { element, size } = scrollBox()
    const title = element.appendChild(document.createElement("h2"))
    const { result } = renderRegion(element)
    expect([...observer.observed]).toEqual([element, title])

    const description = document.createElement("p")
    size.scrollHeight = 150
    element.append(description)
    // Mutation observers report in a microtask.
    await Promise.resolve()
    flushSync()

    expect([...observer.observed]).toEqual([element, title, description])
    expect(result.current).toEqual({ tabindex: 0, role: "region" })
  })

  it("stops watching sizes and children as it unmounts", async () => {
    const observer = stubResizeObserver()
    const { element } = scrollBox()
    const { unmount } = renderRegion(element)

    unmount()
    element.append(document.createElement("p"))
    await Promise.resolve()

    expect(observer.observed.size).toBe(0)
  })

  it("reads once where the browser cannot watch sizes", () => {
    vi.stubGlobal("ResizeObserver", undefined)
    const { element, size } = scrollBox()
    size.scrollHeight = 150

    const { result } = renderRegion(element)

    expect(result.current).toEqual({ tabindex: 0, role: "region" })
  })
})
