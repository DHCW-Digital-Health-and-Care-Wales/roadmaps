import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useRememberedChoice } from "./use-remembered-choice"

const KEY = "roadmaps.items.view"

describe("useRememberedChoice (STY-067 S11, STY-280 S7)", () => {
  /** A page that opens and offers the choice. */
  const open = () =>
    renderHook(() => useRememberedChoice(KEY, ["cards", "compact"]))

  const choose = (
    { result }: ReturnType<typeof open>,
    choice: "cards" | "compact",
  ) => {
    act(() => {
      result.current[1](choice)
    })
    expect(result.current[0]).toBe(choice)
  }

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it("is the first until another is chosen, and the next page to open has that one", () => {
    const first = open()
    expect(first.result.current[0]).toBe("cards")
    choose(first, "compact")
    first.unmount()

    const second = open()
    expect(second.result.current[0]).toBe("compact")
    choose(second, "cards")
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(open().result.current[0]).toBe("cards")
  })

  it("ignores an unknown stored value", () => {
    localStorage.setItem(KEY, "board")
    expect(open().result.current[0]).toBe("cards")
  })

  it("is the first, and still changes for the visit, when storage is blocked", () => {
    for (const method of ["getItem", "setItem"] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError")
      })
    }
    const page = open()
    expect(page.result.current[0]).toBe("cards")
    choose(page, "compact")
  })
})
