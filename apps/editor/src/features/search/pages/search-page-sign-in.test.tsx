import { createHashHistory } from "@tanstack/react-router"
import { act, cleanup, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
  createTestApiSessionInTwo,
} from "@/domain/auth/testing/test-api-session"

import { KEPT_SEARCH_STORAGE_KEY } from "../kept-search"
import { RECENT_SEARCHES_STORAGE_KEY } from "../recent-searches"
import { main, openSearch, results } from "../testing/open-search"

// A shared search through signing in (STY-321), as the tab loads the editor before it and
// after: the provider's page between the two is `tests/e2e/`'s.

const SEARCH = "/dhcw/search?q=letters&-in=now"
const CALLBACK = "/auth/callback?returnTo=%2Fdhcw%2Fsearch"
const NOTICE = /^If you followed a link to a search, open it again/
const stored = () => sessionStorage.getItem(KEPT_SEARCH_STORAGE_KEY)

/** Opens `path` in the tab afresh, signed out unless it says otherwise. */
async function load(path: string, authState: AuthState = { status: "ready" }) {
  cleanup()
  return openSearch({ path, render: { authState } })
}

/** Follows a link signed out, and leaves for the provider. */
async function leaveToSignIn(path: string) {
  const loaded = await load(path)
  const { keptSearch } = loaded.router.options.context
  keptSearch.startSignIn(path.replace(/\?.*/, ""))
  return loaded
}

const signedInTo = (path: string, personId?: string) =>
  load(
    path,
    apiConnected(createTestApiSession(personId ? { personId } : undefined)),
  )

/** Has the browser refuse to keep anything. */
function refuseStorage() {
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
    throw new DOMException("Refused", "SecurityError")
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  sessionStorage.clear()
})

describe("A shared search, signed out (STY-321 S1, S4)", () => {
  it("opens after signing in, its words and filters as they were, once and as no search of theirs", async () => {
    const signIn = await leaveToSignIn(SEARCH)
    expect(signIn.address().pathname).toBe("/sign-in")
    expect(signIn.address().search).toEqual({ returnTo: "/dhcw/search" })

    const { address, router } = await signedInTo(CALLBACK)

    expect(address().pathname).toBe("/dhcw/search")
    expect(address().search).toEqual({ q: "letters", "-in": "now" })
    await waitFor(() => {
      expect(results()).toContain("Hospital letters")
    })
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
    expect(stored()).toBeNull()
    expect(sessionStorage.getItem(RECENT_SEARCHES_STORAGE_KEY)).toBeNull()

    // The sign-in's own pages again, by Back or another visit.
    await act(() =>
      router.navigate({ to: "/sign-in", search: { returnTo: "/dhcw/search" } }),
    )
    expect(address().pathname).toBe("/dhcw/search")
    expect(address().search).toEqual({})
  })

  it.each([
    ["the sign-in was cancelled", "/sign-in?error=sign_in_cancelled"],
    ["a link to another page was opened", "/dhcw/families?token=secret"],
    ["home was opened", "/"],
    ["the new tab's page was opened", "/auth/signed-in"],
  ])("isn't used once %s", async (_name, path) => {
    await load(SEARCH)
    expect(stored()).not.toBeNull()

    await load(path)

    expect(stored()).toBeNull()
  })

  it("stays while the tab leaves to sign in or can't check its session, and goes once it is back without one", async () => {
    const { authClient, router } = await load(SEARCH)
    const at = async (state: AuthState) => {
      act(() => {
        authClient.setState(state)
      })
      await act(() => router.load())
      return stored()
    }
    router.options.context.keptSearch.startSignIn("/dhcw/search")

    expect(await at({ status: "connecting" })).not.toBeNull()
    expect(
      await at({ status: "error", error: "session-check-failed" }),
    ).not.toBeNull()
    expect(await at({ status: "ready" })).toBeNull()
  })

  it("stays as another link is backed out of before the session check answers", async () => {
    const { authClient, router, address } = await load(SEARCH)
    act(() => {
      authClient.setState({ status: "initializing" })
    })
    const waits = vi.spyOn(authClient, "subscribe")
    act(() => {
      router.history.push("/dhcw/search?q=other")
    })
    // The other page's guard, which outlives its page.
    await waitFor(() => {
      expect(waits).toHaveBeenCalled()
    })
    act(() => {
      router.history.back()
    })

    act(() => {
      authClient.setState({ status: "ready" })
    })
    await act(() => router.load())

    expect(address().pathname).toBe("/sign-in")
    expect(stored()).toContain("letters")
    expect(stored()).not.toContain("other")
  })

  it("isn't used from an earlier link's sign-in page, gone back to", async () => {
    const { authClient, address, router } = await load("/dhcw/search")
    act(() => {
      router.history.push("/dhcw/search?q=second")
    })
    await waitFor(() => {
      expect(stored()).toContain("second")
    })
    act(() => {
      router.history.back()
    })
    await waitFor(() => {
      expect(stored()).toBeNull()
    })

    act(() => {
      authClient.setState(apiConnected(createTestApiSession()))
    })

    await waitFor(() => {
      expect(address().pathname).toBe("/dhcw/search")
    })
    expect(address().search).toEqual({})
  })

  it("isn't another person's, whose session had not expired there", async () => {
    await signedInTo("/dhcw/families")
    await leaveToSignIn(SEARCH)

    const { address } = await signedInTo(CALLBACK, "another-person")

    expect(address().search).toEqual({})
    expect(stored()).toBeNull()
  })

  it("isn't kept from results on screen as their person signs out", async () => {
    const { authClient, address } = await signedInTo(SEARCH)

    act(() => {
      authClient.setState({ status: "ready" })
    })

    await waitFor(() => {
      expect(address().pathname).toBe("/sign-in")
    })
    expect(stored()).toBeNull()
  })

  it("isn't kept on going back after signing out to one typed over an open page, which the browser gives no state", async () => {
    window.location.hash = "#/dhcw/families"
    const { authClient, address, router } = await openSearch({
      render: {
        authState: apiConnected(createTestApiSession()),
        history: createHashHistory(),
      },
    })
    window.location.hash = `#${SEARCH}`
    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters", "-in": "now" })
    })
    await act(() => router.navigate({ to: "/account" }))
    act(() => {
      authClient.setState({ status: "ready" })
    })
    await waitFor(() => {
      expect(address().search).toEqual({ returnTo: "/account" })
    })

    window.history.back()

    await waitFor(() => {
      expect(address().search).toEqual({ returnTo: "/dhcw/search" })
    })
    expect(stored()).toBeNull()
  })

  it("is let go where its organisation is not one of the person's", async () => {
    await leaveToSignIn("/cwm-aur/search?q=letters")

    await signedInTo("/auth/callback?returnTo=%2Fcwm-aur%2Fsearch")

    expect(
      main().getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument()
    expect(stored()).toBeNull()
  })
})

describe("A browser that won't keep it (STY-321 S5)", () => {
  it("asks for the link again, until something else is typed", async () => {
    refuseStorage()
    await load(SEARCH)
    const { address, user } = await signedInTo(CALLBACK)
    expect(address().search).toEqual({})
    expect(main().getByText(NOTICE)).toBeInTheDocument()

    await user.type(main().getByRole("searchbox"), "l{Backspace}")
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it("says nothing on coming back to the page, nor on opening it any other way", async () => {
    refuseStorage()
    const { router } = await signedInTo(CALLBACK)
    expect(main().getByText(NOTICE)).toBeInTheDocument()

    await act(() => router.navigate({ to: "/account" }))
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/search",
        params: { tenantSlug: "dhcw" },
      }),
    )
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()

    await signedInTo("/dhcw/search")
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it("says nothing on coming back from another organisation's results page", async () => {
    refuseStorage()
    const { router, address } = await load(
      CALLBACK,
      apiConnected(createTestApiSessionInTwo()),
    )
    expect(main().getByText(NOTICE)).toBeInTheDocument()

    for (const move of [
      () => {
        router.history.push("/cwm-aur/search")
      },
      () => {
        router.history.back()
      },
    ]) {
      const from = address().pathname
      act(move)
      await waitFor(() => {
        expect(address().pathname).not.toBe(from)
      })
      expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
    }
  })

  it("says nothing on coming back from another site to the page as the browser kept it", async () => {
    refuseStorage()
    await signedInTo(CALLBACK)
    expect(main().getByText(NOTICE)).toBeInTheDocument()

    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide"))
    })

    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it("says nothing where the browser keeps things and there was no search", async () => {
    await load("/dhcw/search")
    await signedInTo(CALLBACK)

    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
  })
})
