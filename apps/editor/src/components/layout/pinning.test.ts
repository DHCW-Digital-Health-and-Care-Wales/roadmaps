import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useScrolledPast } from "./pinning"

function crossing(isIntersecting: boolean, bottom: number) {
  return {
    isIntersecting,
    boundingClientRect: { bottom },
  } as IntersectionObserverEntry
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("useScrolledPast", () => {
  it("goes by the latest of several crossings delivered at once", () => {
    const deliver = vi.fn<(entries: IntersectionObserverEntry[]) => void>()
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          deliver.mockImplementation((entries) => {
            callback(entries, {} as IntersectionObserver)
          })
        }
        observe = vi.fn()
        disconnect = vi.fn()
      },
    )
    const element = { current: document.createElement("div") }
    const { result } = renderHook(() => useScrolledPast(element, true))

    // A page that goes to its top and jumps down again before the browser reports either.
    act(() => {
      deliver([crossing(true, 200), crossing(false, -10)])
    })
    expect(result.current).toBe(true)
  })
})
