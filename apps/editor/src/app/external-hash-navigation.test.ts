import { waitFor } from "@testing-library/dom"
import { flushSync } from "svelte"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"

import { goto } from "$app/navigation"
import { match } from "$app/paths"
import { createInvitationTokenStore } from "@/features/auth/invitation-token"
import { setMockPage } from "@/test/kit-mocks.svelte.ts"
import { testEffectRoot } from "@/test/test-effect-root.svelte.ts"

import {
  useExternalHashNavigation,
  type ExternalHashNavigation,
} from "./external-hash-navigation.svelte.ts"

type MatchResult = Awaited<ReturnType<typeof match>>

function kitState(historyIndex: number): Record<string, unknown> {
  return { "sveltekit:metadata": { historyIndex } }
}

function deferred<T>() {
  let resolve: (value: T | PromiseLike<T>) => void = () => undefined
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => {
    queueMicrotask(() => {
      queueMicrotask(() => {
        queueMicrotask(resolve)
      })
    })
  })
}

interface MountOptions {
  readonly isApiMode?: boolean
  readonly initialHistoryIndex?: number | null
  readonly initialHash?: string
}

function mountExternalHash({
  isApiMode = false,
  initialHistoryIndex = 0,
  initialHash = "#/",
}: MountOptions = {}) {
  const state =
    initialHistoryIndex === null ? null : kitState(initialHistoryIndex)
  window.history.replaceState(
    state,
    "",
    initialHash === "" ? "/" : `/${initialHash}`,
  )
  setMockPage({
    url: initialHash.startsWith("#/") ? initialHash.slice(1) : "/",
  })

  const invitationToken = createInvitationTokenStore()

  let handle: ExternalHashNavigation | undefined
  const stopRoot = testEffectRoot(() => {
    handle = useExternalHashNavigation({
      isApiMode,
      getInvitationToken: () => invitationToken,
    })
  })

  // Registered after the composable's capture listener to observe whether
  // `stopImmediatePropagation()` blocked SvelteKit's own popstate handler.
  const downstreamPopState = vi.fn<(event: PopStateEvent) => void>()
  window.addEventListener("popstate", downstreamPopState, { capture: true })

  const stop = () => {
    window.removeEventListener("popstate", downstreamPopState, {
      capture: true,
    })
    stopRoot()
  }
  onTestFinished(stop)

  if (!handle) {
    throw new Error("useExternalHashNavigation did not initialise")
  }

  return {
    nav: handle,
    invitationToken,
    downstreamPopState,
    stop,
  }
}

function dispatchExternalHashPopState(hash: string): void {
  window.history.replaceState(null, "", hash === "" ? "/" : `/${hash}`)
  window.dispatchEvent(new PopStateEvent("popstate", { state: null }))
}

async function stampBridgeFromIndex(
  fromIndex: number,
  toIndex: number,
): Promise<{
  readonly bridgeState: unknown
  readonly downstreamPopState: ReturnType<
    typeof vi.fn<(event: PopStateEvent) => void>
  >
}> {
  const { downstreamPopState } = mountExternalHash({
    initialHistoryIndex: 0,
    initialHash: "#/",
  })

  // Simulate an in-app SvelteKit navigation so the sync effect updates `lastKitIndex`.
  window.history.replaceState(kitState(fromIndex), "", "/#/account")
  setMockPage({ url: "/account" })
  flushSync()

  vi.mocked(match).mockResolvedValueOnce({ id: "/families", params: {} })
  let bridgeState: unknown = null
  vi.mocked(goto).mockImplementationOnce((url) => {
    bridgeState = window.history.state
    const hashUrl = typeof url === "string" ? url : url.href
    window.history.replaceState(kitState(toIndex), "", `/${hashUrl}`)
    setMockPage({ url })
    return Promise.resolve()
  })

  dispatchExternalHashPopState("#/families")
  await waitFor(() => {
    expect(goto).toHaveBeenCalledWith("#/families")
  })

  return { bridgeState, downstreamPopState }
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe("useExternalHashNavigation", () => {
  it("is a no-op when SvelteKit router metadata is absent from history.state", async () => {
    const { nav, downstreamPopState } = mountExternalHash({
      initialHistoryIndex: null,
    })

    dispatchExternalHashPopState("#/families")
    await flushMicrotasks()

    expect(downstreamPopState).toHaveBeenCalledOnce()
    expect(match).not.toHaveBeenCalled()
    expect(goto).not.toHaveBeenCalled()
    expect(nav.unmatchedHash).toBe(false)
  })

  it("stamps a non-null bridge state before calling goto on a matched external hash", async () => {
    const { bridgeState, downstreamPopState } = await stampBridgeFromIndex(2, 3)

    expect(downstreamPopState).not.toHaveBeenCalled()
    expect(bridgeState).toEqual(expect.any(Object))
  })

  it("hops Back when stepping from a later SvelteKit entry onto a stamped bridge", async () => {
    const { bridgeState, downstreamPopState } = await stampBridgeFromIndex(2, 3)
    const backSpy = vi
      .spyOn(window.history, "back")
      .mockImplementation(() => undefined)
    const forwardSpy = vi
      .spyOn(window.history, "forward")
      .mockImplementation(() => undefined)

    window.dispatchEvent(new PopStateEvent("popstate", { state: bridgeState }))

    expect(downstreamPopState).not.toHaveBeenCalled()
    expect(backSpy).toHaveBeenCalledOnce()
    expect(forwardSpy).not.toHaveBeenCalled()
  })

  it("hops Forward when stepping from the prior SvelteKit entry onto a stamped bridge", async () => {
    const { bridgeState, downstreamPopState } = await stampBridgeFromIndex(2, 3)
    const backSpy = vi
      .spyOn(window.history, "back")
      .mockImplementation(() => undefined)
    const forwardSpy = vi
      .spyOn(window.history, "forward")
      .mockImplementation(() => undefined)

    // Land on SvelteKit's entry 2 (lets SvelteKit handle the popstate normally).
    window.dispatchEvent(new PopStateEvent("popstate", { state: kitState(2) }))
    expect(downstreamPopState).toHaveBeenCalledOnce()

    // Stepping Forward onto the bridge hops over it.
    window.dispatchEvent(new PopStateEvent("popstate", { state: bridgeState }))
    expect(downstreamPopState).toHaveBeenCalledOnce()
    expect(forwardSpy).toHaveBeenCalledOnce()
    expect(backSpy).not.toHaveBeenCalled()
  })

  it("replaces in place when a matched external hash targets the current route", async () => {
    mountExternalHash({ initialHistoryIndex: 1, initialHash: "#/" })
    vi.mocked(match).mockResolvedValue({ id: "/", params: {} })

    dispatchExternalHashPopState("#")

    await waitFor(() => {
      expect(goto).toHaveBeenCalledWith("#/", { replace: true })
    })
    expect(window.history.state).toBeNull()
  })

  it("sets unmatchedHash and clears any held invitation token when match returns null", async () => {
    const { nav, invitationToken } = mountExternalHash({
      initialHistoryIndex: 1,
      initialHash: "#/families",
    })
    invitationToken.hold("stale-token")

    dispatchExternalHashPopState("#/does-not-exist")

    await waitFor(() => {
      expect(nav.unmatchedHash).toBe(true)
    })
    expect(invitationToken.read()).toBeNull()
    expect(goto).not.toHaveBeenCalled()
  })

  it("sets unmatchedHash and clears any held invitation token when match rejects", async () => {
    const { nav, invitationToken } = mountExternalHash({
      initialHistoryIndex: 1,
      initialHash: "#/families",
    })
    invitationToken.hold("stale-token")
    vi.mocked(match).mockRejectedValueOnce(new Error("match failed"))

    dispatchExternalHashPopState("#/broken")

    await waitFor(() => {
      expect(nav.unmatchedHash).toBe(true)
    })
    expect(invitationToken.read()).toBeNull()
  })

  it("sets unmatchedHash and clears any held invitation token when goto rejects", async () => {
    const { nav, invitationToken } = mountExternalHash({
      initialHistoryIndex: 1,
      initialHash: "#/families",
    })
    invitationToken.hold("stale-token")
    vi.mocked(match).mockResolvedValueOnce({ id: "/account", params: {} })
    vi.mocked(goto).mockRejectedValueOnce(new Error("goto failed"))

    dispatchExternalHashPopState("#/account")

    await waitFor(() => {
      expect(nav.unmatchedHash).toBe(true)
    })
    expect(invitationToken.read()).toBeNull()
  })

  it("resets unmatchedHash on an in-app navigation via beforeNavigate", async () => {
    const { nav } = mountExternalHash({
      initialHistoryIndex: 1,
      initialHash: "#/families",
    })

    dispatchExternalHashPopState("#/does-not-exist")
    await waitFor(() => {
      expect(nav.unmatchedHash).toBe(true)
    })

    await goto("#/families")
    expect(nav.unmatchedHash).toBe(false)
  })

  it("resets unmatchedHash and yields to SvelteKit on a SvelteKit-owned popstate", async () => {
    const { nav, downstreamPopState } = mountExternalHash({
      initialHistoryIndex: 1,
      initialHash: "#/families",
    })

    dispatchExternalHashPopState("#/does-not-exist")
    await waitFor(() => {
      expect(nav.unmatchedHash).toBe(true)
    })

    window.dispatchEvent(new PopStateEvent("popstate", { state: kitState(1) }))
    expect(nav.unmatchedHash).toBe(false)
    expect(downstreamPopState).toHaveBeenCalledOnce()
  })

  it("drops a stale match() resolution superseded by a newer external popstate", async () => {
    const { nav, invitationToken } = mountExternalHash({
      initialHistoryIndex: 0,
      initialHash: "#/",
    })
    invitationToken.hold("active-token")

    const first = deferred<MatchResult>()
    const second = deferred<MatchResult>()
    vi.mocked(match)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    dispatchExternalHashPopState("#/slow")
    dispatchExternalHashPopState("#/families")

    second.resolve({ id: "/families", params: {} })
    await waitFor(() => {
      expect(goto).toHaveBeenCalledWith("#/families")
    })

    first.resolve(null)
    await flushMicrotasks()
    expect(goto).toHaveBeenCalledOnce()
    expect(nav.unmatchedHash).toBe(false)
    expect(invitationToken.read()).toBe("active-token")
  })

  it("drops a pending match() resolution superseded by an in-app navigation", async () => {
    const { nav } = mountExternalHash({
      initialHistoryIndex: 0,
      initialHash: "#/",
    })

    const pending = deferred<MatchResult>()
    vi.mocked(match).mockReturnValueOnce(pending.promise)

    dispatchExternalHashPopState("#/account")
    await goto("#/families")

    pending.resolve({ id: "/account", params: {} })
    await flushMicrotasks()
    expect(goto).toHaveBeenCalledOnce()
    expect(goto).toHaveBeenCalledWith("#/families")
    expect(nav.unmatchedHash).toBe(false)
  })

  it("drops a pending match() resolution superseded by an in-page #anchor popstate", async () => {
    mountExternalHash({ initialHistoryIndex: 0, initialHash: "#/" })

    const anchor = document.body.appendChild(document.createElement("section"))
    anchor.id = "details"

    const pending = deferred<MatchResult>()
    vi.mocked(match).mockReturnValueOnce(pending.promise)

    dispatchExternalHashPopState("#/account")
    dispatchExternalHashPopState("#details")

    pending.resolve({ id: "/account", params: {} })
    await flushMicrotasks()
    expect(goto).not.toHaveBeenCalled()
  })

  it("drops a pending match() resolution after unmount", async () => {
    const { stop } = mountExternalHash({
      initialHistoryIndex: 0,
      initialHash: "#/",
    })

    const afterUnmount = deferred<MatchResult>()
    vi.mocked(match).mockReturnValueOnce(afterUnmount.promise)

    dispatchExternalHashPopState("#/account")
    stop()
    afterUnmount.resolve({ id: "/account", params: {} })
    await flushMicrotasks()

    expect(goto).not.toHaveBeenCalled()
  })

  it("scrolls and focuses a percent-encoded #anchor and removes its temporary tabindex on blur", () => {
    mountExternalHash({ initialHistoryIndex: 0, initialHash: "#/families" })

    const target = document.body.appendChild(document.createElement("section"))
    target.id = "my section"
    const scrollSpy = vi.spyOn(target, "scrollIntoView")
    const focusSpy = vi.spyOn(target, "focus")

    dispatchExternalHashPopState("#my%20section")

    expect(scrollSpy).toHaveBeenCalledOnce()
    expect(target).toHaveAttribute("tabindex", "-1")
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
    expect(match).not.toHaveBeenCalled()
    expect(goto).not.toHaveBeenCalled()

    target.dispatchEvent(new FocusEvent("blur"))
    expect(target).not.toHaveAttribute("tabindex")
  })

  it("preserves an existing tabindex on an in-page #anchor target across blur", () => {
    mountExternalHash({ initialHistoryIndex: 0, initialHash: "#/families" })

    const target = document.body.appendChild(document.createElement("div"))
    target.id = "preset-anchor"
    target.setAttribute("tabindex", "0")
    const focusSpy = vi.spyOn(target, "focus")

    dispatchExternalHashPopState("#preset-anchor")

    expect(target).toHaveAttribute("tabindex", "0")
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
    target.dispatchEvent(new FocusEvent("blur"))
    expect(target).toHaveAttribute("tabindex", "0")
  })

  it("falls through to route resolution when a bare #fragment matches no element", async () => {
    mountExternalHash({ initialHistoryIndex: 0, initialHash: "#/families" })

    dispatchExternalHashPopState("#missing-anchor")

    await waitFor(() => {
      expect(match).toHaveBeenCalledWith("#/missing-anchor")
    })
  })

  it.each([
    {
      label:
        "API mode strips and holds the token and routes to the canonical address",
      isApiMode: true,
      hash: "#/Invitations/Accept?token=secret-token&from=email",
      expectedHash: "#/invitations/accept?from=email",
      matchedRoute: {
        id: "/(gate)/invitations/accept",
        params: {},
      } as MatchResult,
      expectedToken: "secret-token",
      expectedUnmatched: false,
    },
    {
      label: "Sheets mode strips the token from the URL without holding it",
      isApiMode: false,
      hash: "#/invitations/accept?token=sheets-secret",
      expectedHash: "#/invitations/accept",
      matchedRoute: null as MatchResult,
      expectedToken: null,
      expectedUnmatched: true,
    },
  ])(
    "invitation links: $label",
    async ({
      isApiMode,
      hash,
      expectedHash,
      matchedRoute,
      expectedToken,
      expectedUnmatched,
    }) => {
      const { nav, invitationToken } = mountExternalHash({
        isApiMode,
        initialHistoryIndex: 0,
        initialHash: "#/dhcw/",
      })
      vi.mocked(match).mockResolvedValueOnce(matchedRoute)

      dispatchExternalHashPopState(hash)

      expect(window.location.hash).toBe(expectedHash)
      expect(window.location.href).not.toContain("secret")
      expect(invitationToken.read()).toBe(expectedToken)

      if (expectedUnmatched) {
        await waitFor(() => {
          expect(nav.unmatchedHash).toBe(true)
        })
      } else {
        await waitFor(() => {
          expect(goto).toHaveBeenCalledWith(expectedHash)
        })
        expect(nav.unmatchedHash).toBe(false)
      }
    },
  )
})
