import "@testing-library/jest-dom/vitest"
import { cleanup, configure } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, vi } from "vitest"

import { server } from "@/test/msw-server"

// `findBy` and `waitFor` wait 1 s by default, which a page test's render outlasts on a
// busy host (DEF-022).
configure({ asyncUtilTimeout: 3_000 })

// jsdom does not implement scrolling; TanStack Router calls it on navigation.
window.scrollTo = () => undefined
Element.prototype.scrollIntoView = () => undefined

// Match no media query by default (overriding jsdom's 1024x768 virtual screen), so
// nothing pins (`usePinning`) and page tests render phone layout unless they call
// `matchMediaQueries(...)`.
window.matchMedia = (query) => {
  const onchange: MediaQueryList["onchange"] = null
  return Object.assign(new EventTarget(), {
    matches: false,
    media: query,
    onchange,
  }) as MediaQueryList
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" })
})

afterEach(() => {
  cleanup()
  if (vi.isFakeTimers()) {
    // jsdom 31.1+ schedules RenderingScheduler frames on global setTimeout (1000 / 60 ms).
    // Drain one frame after unmounting so #updateRendering clears its private #timer
    // before real timers return; otherwise a stranded fake timer deadlocks
    // requestAnimationFrame for later tests in the same file.
    vi.advanceTimersByTime(20)
    vi.useRealTimers()
  }
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})
