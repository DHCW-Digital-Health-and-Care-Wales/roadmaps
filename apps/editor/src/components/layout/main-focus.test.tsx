import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { act, render, screen, waitFor } from "@testing-library/react"
import { useEffect, useLayoutEffect, useRef } from "react"
import { describe, expect, it } from "vitest"

import { flushMicrotasks } from "@/test/deferred"

import {
  focusPageTarget,
  useFocusOnNavigation,
  useRescueFocus,
} from "./main-focus"

function Shell() {
  const mainRef = useRef<HTMLElement>(null)
  useFocusOnNavigation(mainRef)
  return (
    <main ref={mainRef} tabIndex={-1}>
      <Outlet />
    </main>
  )
}

function ClaimingPage() {
  const bannerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    focusPageTarget(bannerRef.current)
  }, [])
  return (
    <div ref={bannerRef} tabIndex={-1} role="region" aria-label="Saved version">
      Banner
    </div>
  )
}

function PlainPage() {
  return <p>Plain page</p>
}

describe("focusPageTarget and useFocusOnNavigation", () => {
  it("keeps focus on a page-claimed target across navigation while still focusing main on ordinary navigations", async () => {
    const rootRoute = createRootRoute({ component: Shell })
    const startRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/",
      component: PlainPage,
    })
    const claimedTargetRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/families",
      component: ClaimingPage,
    })
    const otherRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/account",
      component: PlainPage,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        startRoute,
        claimedTargetRoute,
        otherRoute,
      ]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    })

    await act(() => router.load())
    render(<RouterProvider router={router} />)

    await act(() => router.navigate({ to: "/families" }))
    expect(screen.getByRole("region", { name: "Saved version" })).toHaveFocus()

    await act(() => router.navigate({ to: "/account" }))
    expect(screen.getByRole("main")).toHaveFocus()
  })
})

function RescueHarness({
  showButton,
  showReplacement,
  insideDrawer = false,
  focusOutsideModalOnHide = false,
}: {
  showButton: boolean
  showReplacement: boolean
  insideDrawer?: boolean
  focusOutsideModalOnHide?: boolean
}) {
  const drawerRef = useRef<HTMLDivElement>(null)
  const outsideModalRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const fallbackRef = useRef<HTMLButtonElement>(null)
  const replacementRef = useRef<HTMLAnchorElement>(null)
  useRescueFocus(
    containerRef,
    () => replacementRef.current ?? fallbackRef.current,
  )
  // Simulate focus landing on a `role="dialog"` during the exact commit that removes the
  // focused button (before MutationObserver's microtask fires): either the enclosing drawer
  // popup (Base UI Dialog) or an unrelated outside modal opening at the same commit.
  useLayoutEffect(() => {
    if (showButton) return
    if (insideDrawer) {
      drawerRef.current?.focus()
    } else if (focusOutsideModalOnHide) {
      outsideModalRef.current?.focus()
    }
  }, [showButton, insideDrawer, focusOutsideModalOnHide])
  const body = (
    <div ref={containerRef}>
      <button ref={fallbackRef} type="button">
        Fallback
      </button>
      {showButton && <button type="button">Filter</button>}
      {showReplacement && (
        <a ref={replacementRef} href="#draft">
          Sole link
        </a>
      )}
    </div>
  )
  return (
    <>
      {insideDrawer ? (
        <div ref={drawerRef} role="dialog" tabIndex={-1} aria-label="Menu">
          {body}
        </div>
      ) : (
        body
      )}
      {focusOutsideModalOnHide && (
        <div
          ref={outsideModalRef}
          role="dialog"
          tabIndex={-1}
          aria-label="Confirm"
        >
          Confirm
        </div>
      )}
    </>
  )
}

describe("useRescueFocus (STY-219 D6)", () => {
  it("moves focus to resolveTarget when a focused control disappears, including inside an enclosing drawer and after container remount", async () => {
    const { rerender } = render(
      <RescueHarness showButton showReplacement={false} insideDrawer />,
    )
    const filter = screen.getByRole("button", { name: "Filter" })
    filter.focus()
    expect(filter).toHaveFocus()

    rerender(<RescueHarness showButton={false} showReplacement insideDrawer />)
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Sole link" })).toHaveFocus()
    })

    // Switching out of the drawer remounts containerRef; without a replacement link, falls back to Fallback.
    rerender(<RescueHarness showButton showReplacement={false} />)
    screen.getByRole("button", { name: "Filter" }).focus()
    rerender(<RescueHarness showButton={false} showReplacement={false} />)
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Fallback" })).toHaveFocus()
    })
  })

  it("rescues focus when Chromium fires focusout synchronously while the removed element is still connected", async () => {
    const { rerender } = render(
      <RescueHarness showButton showReplacement={false} />,
    )
    const filter = screen.getByRole("button", { name: "Filter" })
    filter.focus()
    expect(filter).toHaveFocus()

    // Chromium fires `focusout` with `relatedTarget: null` before detaching a removed
    // focused node, so `event.target.isConnected` is still `true` inside `focusout`.
    filter.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: null }),
    )
    rerender(<RescueHarness showButton={false} showReplacement />)
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Sole link" })).toHaveFocus()
    })
  })

  it("rescues focus when a focused control becomes disabled before unmounting, unless focus moved elsewhere", async () => {
    const { rerender } = render(
      <>
        <RescueHarness showButton showReplacement={false} />
        <button type="button">Outside</button>
      </>,
    )
    const filter = screen.getByRole<HTMLButtonElement>("button", {
      name: "Filter",
    })
    filter.focus()
    filter.disabled = true
    filter.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: null }),
    )
    // Simulate Chromium resetting activeElement to body on disable.
    filter.blur()
    await flushMicrotasks()

    rerender(
      <>
        <RescueHarness showButton={false} showReplacement />
        <button type="button">Outside</button>
      </>,
    )
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Sole link" })).toHaveFocus()
    })

    // If the user moves focus outside while disabled (even if they then blur to body),
    // removing the disabled control later must not steal focus back.
    rerender(
      <>
        <RescueHarness showButton showReplacement={false} />
        <button type="button">Outside</button>
      </>,
    )
    const secondFilter = screen.getByRole<HTMLButtonElement>("button", {
      name: "Filter",
    })
    const outside = screen.getByRole("button", { name: "Outside" })
    secondFilter.focus()
    secondFilter.disabled = true
    secondFilter.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: null }),
    )
    await flushMicrotasks()
    outside.focus()
    outside.blur()
    await flushMicrotasks()

    rerender(
      <>
        <RescueHarness showButton={false} showReplacement />
        <button type="button">Outside</button>
      </>,
    )
    await flushMicrotasks()
    expect(document.body).toHaveFocus()
  })

  it("does not steal focus when the user blurred intentionally to body before the control disappeared", async () => {
    const { rerender } = render(
      <RescueHarness showButton showReplacement={false} />,
    )
    const filter = screen.getByRole("button", { name: "Filter" })
    filter.focus()
    filter.blur()
    await flushMicrotasks()

    rerender(<RescueHarness showButton={false} showReplacement />)
    await flushMicrotasks()
    expect(document.body).toHaveFocus()
  })

  it("never steals focus from an unrelated modal role=dialog opened on the same commit", async () => {
    const { rerender } = render(
      <RescueHarness
        showButton
        showReplacement={false}
        focusOutsideModalOnHide
      />,
    )
    screen.getByRole("button", { name: "Filter" }).focus()

    rerender(
      <RescueHarness
        showButton={false}
        showReplacement={false}
        focusOutsideModalOnHide
      />,
    )
    await flushMicrotasks()
    expect(screen.getByRole("dialog", { name: "Confirm" })).toHaveFocus()
  })
})
