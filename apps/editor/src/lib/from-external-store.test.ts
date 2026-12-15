import { flushSync, tick } from "svelte"
import { describe, expect, it, vi } from "vitest"

import { createExternalStore } from "./external-store"
import { fromExternalStore } from "./from-external-store.svelte.ts"
import { testEffect, testEffectRoot } from "@/test/test-effect-root.svelte.ts"

describe("fromExternalStore", () => {
  it("reads the current snapshot and updates synchronously with flushSync", () => {
    const store = createExternalStore("initial")
    const reactive = fromExternalStore(store)
    const seen: string[] = []

    const stop = testEffectRoot(() => {
      testEffect(() => {
        seen.push(reactive.current)
      })
    })
    expect(seen).toEqual(["initial"])

    flushSync(() => {
      store.setSnapshot("updated")
    })
    expect(seen).toEqual(["initial", "updated"])
    expect(reactive.current).toBe("updated")

    // Identical snapshots do not re-trigger effects.
    flushSync(() => {
      store.setSnapshot("updated")
    })
    expect(seen).toEqual(["initial", "updated"])

    stop()
  })

  it("supports the (subscribe, getSnapshot) overload for derived snapshots", () => {
    const store = createExternalStore(2)
    const doubled = fromExternalStore(
      store.subscribe,
      () => store.getSnapshot() * 2,
    )
    const seen: number[] = []

    const stop = testEffectRoot(() => {
      testEffect(() => {
        seen.push(doubled.current)
      })
    })
    expect(seen).toEqual([4])

    flushSync(() => {
      store.setSnapshot(5)
    })
    expect(seen).toEqual([4, 10])

    stop()
  })

  it("unsubscribes once no effect reads it, and reads safely outside effects", async () => {
    const store = createExternalStore(1)
    const unsubscribe = vi.fn()
    const subscribe = vi.fn((listener: () => void) => {
      const stopStore = store.subscribe(listener)
      return () => {
        unsubscribe()
        stopStore()
      }
    })
    const reactive = fromExternalStore(subscribe, store.getSnapshot)

    // Reading outside a tracking context does not subscribe.
    expect(reactive.current).toBe(1)
    expect(subscribe).not.toHaveBeenCalled()

    const stop = testEffectRoot(() => {
      testEffect(() => {
        expect(reactive.current).toBe(1)
      })
    })
    expect(subscribe).toHaveBeenCalledOnce()

    stop()
    await tick()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })
})
