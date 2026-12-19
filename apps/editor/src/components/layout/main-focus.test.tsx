import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { act, render, screen } from "@testing-library/react"
import { useEffect, useRef } from "react"
import { describe, expect, it } from "vitest"

import { focusPageTarget, useFocusOnNavigation } from "./main-focus"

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
