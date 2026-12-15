import "@testing-library/jest-dom/vitest"
import { configure } from "@testing-library/dom"
import { cleanup } from "@testing-library/svelte"
import { afterAll, afterEach, beforeAll } from "vitest"

import { resetKitTestState } from "@/test/kit-mocks.svelte.ts"
import { server } from "@/test/msw-server"

// `findBy` and `waitFor` wait 1 s by default, which a page test's render outlasts on a
// busy host (DEF-022).
configure({ asyncUtilTimeout: 3_000 })

// jsdom does not implement scrolling; the router calls it on navigation.
window.scrollTo = () => undefined
Element.prototype.scrollIntoView = () => undefined

// jsdom lays nothing out, so `getClientRects()` always returns an empty list, which
// makes `bits-ui`'s `useFloating` (`isReferenceHidden`) mark every menu and tooltip
// wrapper `visibility: hidden` and `tabbable` treat every control as hidden.
function domRectList(rects: DOMRect[]): DOMRectList {
  return Object.assign(rects, {
    item: (index: number) => rects[index] ?? null,
  })
}

function isRendered(element: Element): boolean {
  if (!element.isConnected) return false
  let node: Element | null = element
  while (node) {
    if (
      (node instanceof HTMLElement && node.hidden) ||
      getComputedStyle(node).display === "none"
    ) {
      return false
    }
    node = node.parentElement
  }
  return true
}

Element.prototype.getClientRects = function (this: Element) {
  return isRendered(this)
    ? domRectList([this.getBoundingClientRect()])
    : domRectList([])
}

// Nor media queries, nor layout: no query matches, so nothing pins (`usePinning`).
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
  resetKitTestState()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})
