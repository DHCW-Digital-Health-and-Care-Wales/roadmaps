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
}: {
  showButton: boolean
  showReplacement: boolean
  insideDrawer?: boolean
}) {
  const drawerRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const fallbackRef = useRef<HTMLButtonElement>(null)
  const replacementRef = useRef<HTMLAnchorElement>(null)
  useRescueFocus(
    containerRef,
    () => replacementRef.current ?? fallbackRef.current,
  )
  // Simulate Base UI's drawer catching focus on its enclosing `role="dialog"` during the
  // commit that removes the focused button, before MutationObserver's microtask fires.
  useLayoutEffect(() => {
    if (!showButton && insideDrawer) {
      drawerRef.current?.focus()
    }
  }, [showButton, insideDrawer])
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
  return insideDrawer ? (
    <div ref={drawerRef} role="dialog" tabIndex={-1} aria-label="Menu">
      {body}
    </div>
  ) : (
    body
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

  it("never steals focus from an unrelated modal role=dialog", async () => {
    const { rerender } = render(
      <>
        <RescueHarness showButton showReplacement={false} />
        <div role="dialog" tabIndex={-1} aria-label="Confirm">
          Confirm
        </div>
      </>,
    )
    screen.getByRole("button", { name: "Filter" }).focus()
    const modal = screen.getByRole("dialog", { name: "Confirm" })
    modal.focus()
    expect(modal).toHaveFocus()

    rerender(
      <>
        <RescueHarness showButton={false} showReplacement={false} />
        <div role="dialog" tabIndex={-1} aria-label="Confirm">
          Confirm
        </div>
      </>,
    )
    await Promise.resolve()
    expect(modal).toHaveFocus()
  })
})
