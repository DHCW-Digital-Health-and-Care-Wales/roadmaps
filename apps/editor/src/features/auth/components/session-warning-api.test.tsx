import { act, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { renderWithProviders } from "@/test/render-with-providers"

const MINUTE_MS = 60_000
const roadmaps = [createTestRoadmap("producta", "Product A roadmap")]

afterEach(() => {
  vi.useRealTimers()
})

/**
 * Renders the workspace signed in, then (on fake timers) moves the session's idle end to
 * `endsInMs` from now, its 10-hour limit `limitInMs` from now or, by default, ten hours.
 * Rendering happens on real timers: the router loads on them. Events are fired directly:
 * user-event waits on a timer that Vitest's fake timers never run.
 */
async function renderSession(endsInMs: number, limitInMs = 600 * MINUTE_MS) {
  const setup = await renderWithProviders({
    authMode: "api",
    authState: apiConnected(),
    path: "/dhcw",
    roadmaps,
  })
  expect(await screen.findByRole("link", { name: /Product A/ })).toBeVisible()
  vi.useFakeTimers({ now: Date.now() })
  const session = createTestApiSession({
    idleExpiresAt: Date.now() + endsInMs,
    absoluteExpiresAt: Date.now() + limitInMs,
  })
  act(() => {
    setup.authClient.setState(apiConnected(session))
  })
  advance(0)
  return { ...setup, session }
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

function dialog() {
  return screen.queryByRole("alertdialog")
}

describe("the session warning in API mode (STY-109 D6, D18)", () => {
  it("offers Stay signed in and Sign out for the idle limit, and no Sign in again", async () => {
    await renderSession(2 * MINUTE_MS)

    const open = screen.getByRole("alertdialog", {
      name: "Your session is about to end",
    })
    expect(open).toHaveAccessibleDescription(
      "Your session ends in 2 minutes. After that, you'll need to sign in again.",
    )
    expect(
      within(open).getByRole("button", { name: "Stay signed in" }),
    ).toBeInTheDocument()
    expect(
      within(open).getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument()
    expect(
      within(open).queryByRole("link", { name: /Sign in again/ }),
    ).not.toBeInTheDocument()
    expect(
      within(open).queryByRole("button", { name: "Disconnect" }),
    ).not.toBeInTheDocument()
  })

  it("extends the session inside the Stay signed in click, closing the warning", async () => {
    const { authClient } = await renderSession(2 * MINUTE_MS)

    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }))

    expect(authClient.connect).toHaveBeenCalledOnce()
    expect(dialog()).not.toBeInTheDocument()
  })

  it("signs out when asked, closing the warning first", async () => {
    const { authClient } = await renderSession(2 * MINUTE_MS)

    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Sign out",
      }),
    )

    expect(authClient.disconnect).toHaveBeenCalledOnce()
    expect(dialog()).not.toBeInTheDocument()
  })

  it("closes when a later expiry arrives", async () => {
    const { authClient } = await renderSession(2 * MINUTE_MS)
    expect(dialog()).toBeInTheDocument()

    act(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({ idleExpiresAt: Date.now() + 60 * MINUTE_MS }),
        ),
      )
    })

    expect(dialog()).not.toBeInTheDocument()
  })
})

describe("the session warning at the 10-hour limit (STY-109 D6, D18)", () => {
  // Both limits meet: the idle expiry has been pushed up to the absolute one.
  const atLimit = 2 * MINUTE_MS

  it("says the limit is near and offers Sign in again, in a new tab, in place of Stay signed in", async () => {
    await renderSession(atLimit, atLimit)

    const open = screen.getByRole("alertdialog", {
      name: "Your session is about to end",
    })
    expect(open).toHaveAccessibleDescription(
      "Your session reaches its 10-hour limit in 2 minutes. Sign in again in a new tab to keep working. Your changes stay in this tab.",
    )
    const again = within(open).getByRole("link", {
      name: "Sign in again (opens in a new tab)",
    })
    expect(again).toHaveAttribute("target", "_blank")
    expect(again).toHaveAttribute("rel", "noopener")
    expect(
      within(open).queryByRole("button", { name: "Stay signed in" }),
    ).not.toBeInTheDocument()
    expect(
      within(open).getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument()
  })

  it("does not extend anything: the link is the way on", async () => {
    const { authClient } = await renderSession(atLimit, atLimit)

    expect(authClient.connect).not.toHaveBeenCalled()
  })

  it("closes once the tab finds the later limit of a new sign-in", async () => {
    const { authClient } = await renderSession(atLimit, atLimit)
    expect(dialog()).toBeInTheDocument()

    act(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({
            idleExpiresAt: Date.now() + 60 * MINUTE_MS,
            absoluteExpiresAt: Date.now() + 600 * MINUTE_MS,
          }),
        ),
      )
    })

    expect(dialog()).not.toBeInTheDocument()
  })

  it("warns about the idle limit, not the 10-hour one, while the idle expiry is the sooner", async () => {
    await renderSession(atLimit, atLimit + 5 * MINUTE_MS)

    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "Your session ends in 2 minutes.",
    )
    expect(
      screen.getByRole("button", { name: "Stay signed in" }),
    ).toBeInTheDocument()
  })
})
