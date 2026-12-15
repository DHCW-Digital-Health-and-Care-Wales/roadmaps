import { flushSync } from "svelte"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  testEffect,
  testEffectRoot,
  testState,
} from "@/test/test-effect-root.svelte.ts"
import { createMeasure, type MeasuredValue } from "./use-measure.svelte.ts"

/** jsdom watches no sizes and loads no fonts: stand-ins the test drives. */
function stubLayout() {
  const resized: (() => void)[] = []
  const disconnect = vi.fn()
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resized.push(callback)
      }
      observe() {
        // The test reports sizes itself, through `resize`.
      }
      disconnect = disconnect
    },
  )
  let fontsReady = () => {
    // Replaced as the promise is made.
  }
  const ready = new Promise<void>((resolve) => {
    fontsReady = resolve
  })
  Object.defineProperty(document, "fonts", {
    value: { ready },
    configurable: true,
  })
  return {
    resize: () => {
      flushSync(() => {
        for (const callback of resized) callback()
      })
    },
    fontsReady: async () => {
      fontsReady()
      await ready
      flushSync()
    },
    disconnect,
  }
}

/** Runs `createMeasure` attached to one element whose measurement the test controls. */
function mountMeasure() {
  const element = testState<HTMLElement | null>(document.createElement("div"))
  const content = testState("a")
  let width = 1
  const measure = vi.fn(() => width)
  let measured: MeasuredValue<number> | undefined

  const unmount = testEffectRoot(() => {
    measured = createMeasure(() => content.value, measure, 0)
    const active = measured
    testEffect(() => {
      const target = element.value
      if (!target) return
      return active.attach(target)
    })
  })

  return {
    get current() {
      return measured?.current ?? 0
    },
    measure,
    setContent: (next: string) => {
      flushSync(() => {
        content.value = next
      })
    },
    setWidth: (next: number) => {
      width = next
    },
    unmount,
  }
}

describe("createMeasure", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(document, "fonts")
  })

  it("measures as it is first drawn, once where the browser cannot watch sizes", () => {
    const view = mountMeasure()

    expect(view.current).toBe(1)
    expect(view.measure).toHaveBeenCalledOnce()
    view.unmount()
  })

  it("returns unmeasured until the attachment mounts onto an element", () => {
    const element = testState<HTMLElement | null>(null)
    const measure = vi.fn(() => 42)
    let measured: MeasuredValue<number> | undefined

    const unmount = testEffectRoot(() => {
      measured = createMeasure(() => "text", measure, 0)
      const active = measured
      testEffect(() => {
        const target = element.value
        if (!target) return
        return active.attach(target)
      })
    })

    expect(measured?.current).toBe(0)
    expect(measure).not.toHaveBeenCalled()

    flushSync(() => {
      element.value = document.createElement("div")
    })
    expect(measured?.current).toBe(42)
    expect(measure).toHaveBeenCalledOnce()

    unmount()
  })

  const triggers: {
    when: string
    change: (changes: Changes) => void | Promise<void>
  }[] = [
    {
      when: "the content changes",
      change: ({ view }) => {
        view.setContent("b")
      },
    },
    {
      when: "the element's size changes",
      change: ({ layout }) => {
        layout.resize()
      },
    },
    {
      when: "the fonts are ready",
      change: ({ layout }) => layout.fontsReady(),
    },
  ]

  it.each(triggers)("measures again when $when", async ({ change }) => {
    const layout = stubLayout()
    const view = mountMeasure()
    view.setWidth(2)

    await change({ view, layout })

    expect(view.current).toBe(2)
    view.unmount()
  })

  it("stops watching once gone, a late font measuring nothing", async () => {
    const layout = stubLayout()
    const view = mountMeasure()

    view.unmount()
    await layout.fontsReady()

    expect(layout.disconnect).toHaveBeenCalledOnce()
    expect(view.measure).toHaveBeenCalledOnce()
  })
})

interface Changes {
  view: ReturnType<typeof mountMeasure>
  layout: ReturnType<typeof stubLayout>
}
