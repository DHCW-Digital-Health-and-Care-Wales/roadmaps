import { afterEach, describe, expect, it, vi } from "vitest"

import { testEffectRoot } from "@/test/test-effect-root.svelte.ts"

import {
  ITEMS_VIEW_STORAGE_KEY,
  readItemsView,
  storeItemsView,
  useItemsView,
} from "./use-items-view.svelte.ts"

describe("the items' view, kept on the device (STY-067 S11)", () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it("is Cards until Compact is chosen, and remembers the choice", () => {
    expect(readItemsView()).toBe("cards")

    storeItemsView("compact")
    expect(readItemsView()).toBe("compact")

    storeItemsView("cards")
    expect(readItemsView()).toBe("cards")
    expect(localStorage.getItem(ITEMS_VIEW_STORAGE_KEY)).toBeNull()
  })

  it("ignores an unknown stored value", () => {
    localStorage.setItem(ITEMS_VIEW_STORAGE_KEY, "board")
    expect(readItemsView()).toBe("cards")
  })

  it("shows Cards, and still switches for the visit, when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError")
    })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError")
    })

    let view!: ReturnType<typeof useItemsView>
    const cleanup = testEffectRoot(() => {
      view = useItemsView()
    })
    expect(view.current).toBe("cards")
    view.choose("compact")
    expect(view.current).toBe("compact")
    cleanup()
  })

  it("is read again by the next page that opens", () => {
    let first!: ReturnType<typeof useItemsView>
    const cleanupFirst = testEffectRoot(() => {
      first = useItemsView()
    })
    first.choose("compact")
    cleanupFirst()

    let second!: ReturnType<typeof useItemsView>
    const cleanupSecond = testEffectRoot(() => {
      second = useItemsView()
    })
    expect(second.current).toBe("compact")
    cleanupSecond()
  })
})
