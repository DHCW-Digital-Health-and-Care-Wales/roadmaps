/**
 * SvelteKit 3 hash-router workaround for external `popstate` events.
 *
 * SvelteKit 3's hash router calls `location.reload()` when a `popstate` arrives without
 * its `sveltekit:metadata` (URL-bar hash edits or external hash navigation). In this
 * editor, Google Sheets access tokens and pending edits live in memory only (ADR-003),
 * so reloading would wipe them. Intercepting non-metadata hash `popstate` events routes
 * matched addresses through the SPA router with a zero-rewind history bridge, renders
 * `NotFoundPage` in-app for unmatched paths, and scrolls/focuses in-page `#anchor`
 * targets.
 *
 * Remove this module once CHO-107 moves the editor to path routing.
 */
import { beforeNavigate, goto } from "$app/navigation"
import { match } from "$app/paths"
import { page } from "$app/state"
import type { ResolvedPathname } from "$app/types"
import {
  canonicalInvitationAddress,
  takeInvitationToken,
  type InvitationTokenStore,
} from "@/features/auth/invitation-token"
import { parseHashRouteUrl } from "@/lib/hash-route-url"
import { resolveHashPath } from "@/lib/resolve-route"

const EXTERNAL_BRIDGE_KEY = "roadmaps:externalHashBridge"

export interface ExternalHashNavigationOptions {
  /** Whether the editor runs in API mode (invitation tokens are held in memory only in API mode). */
  readonly isApiMode: boolean
  /** Returns the store that holds an invitation token in API mode and clears it fail-closed on unmatched/failed routes. */
  readonly getInvitationToken: () => Pick<
    InvitationTokenStore,
    "hold" | "clear"
  >
}

export interface ExternalHashNavigation {
  /** Whether the current external hash did not match any SvelteKit route and should render `NotFoundPage`. */
  readonly unmatchedHash: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function readNumericProperty(state: unknown, key: string): number | null {
  if (!isRecord(state)) return null
  const value = state[key]
  return typeof value === "number" ? value : null
}

function getKitHistoryIndex(state: unknown): number | null {
  if (!isRecord(state)) return null
  return readNumericProperty(state["sveltekit:metadata"], "historyIndex")
}

function getExternalBridgeIndex(state: unknown): number | null {
  return readNumericProperty(state, EXTERNAL_BRIDGE_KEY)
}

function resolveHashAddress(address: string): ResolvedPathname {
  const queryAt = address.indexOf("?")
  const pathname = queryAt === -1 ? address : address.slice(0, queryAt)
  const search = queryAt === -1 ? "" : address.slice(queryAt)
  return resolveHashPath(pathname, search)
}

function safeDecodeFragment(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

function scrollAndFocusFragment(target: HTMLElement): void {
  target.scrollIntoView()
  if (!target.hasAttribute("tabindex") && target.tabIndex < 0) {
    target.tabIndex = -1
    target.addEventListener(
      "blur",
      () => {
        target.removeAttribute("tabindex")
      },
      { once: true },
    )
  }
  target.focus({ preventScroll: true })
}

function isCurrentRouteUrl(target: ResolvedPathname): boolean {
  return (
    parseHashRouteUrl(new URL(target, window.location.href)).href ===
    parseHashRouteUrl(page.url).href
  )
}

/**
 * Keeps external hash `popstate` events inside the SPA router without reloading the tab.
 * Active only when SvelteKit's real client router booted (i.e. `window.history.state`
 * carries `sveltekit:metadata.historyIndex`), so unit-test kit mocks remain a no-op.
 */
export function useExternalHashNavigation({
  isApiMode,
  getInvitationToken,
}: ExternalHashNavigationOptions): ExternalHashNavigation {
  let unmatchedHash = $state(false)
  let lastKitIndex = 0
  let matchSeq = 0

  function syncKitHistoryIndex(state: unknown = window.history.state): void {
    const index = getKitHistoryIndex(state)
    if (index !== null) {
      lastKitIndex = index
    }
  }

  beforeNavigate((navigation) => {
    if (navigation.type === "leave") return
    unmatchedHash = false
    matchSeq += 1
  })

  function syncAfterPageChange(...deps: readonly unknown[]): void {
    if (deps.length > 0) syncKitHistoryIndex()
  }

  $effect(() => {
    // Sync SvelteKit's latest `historyIndex` after both full (`page.url`) and shallow
    // (`page.state`) navigations; SvelteKit writes `sveltekit:metadata` before updating `page`.
    syncAfterPageChange(page.url, page.state)
  })

  $effect(() => {
    const initialKitIndex = getKitHistoryIndex(window.history.state)
    if (initialKitIndex === null) return
    lastKitIndex = initialKitIndex

    let navSeq = 0

    async function gotoTracked(
      target: ResolvedPathname,
      seq: number,
      options?: { readonly replace?: boolean },
    ): Promise<void> {
      try {
        await (options ? goto(target, options) : goto(target))
        syncKitHistoryIndex()
      } catch {
        if (seq === navSeq) {
          getInvitationToken().clear()
          unmatchedHash = true
        }
      }
    }

    async function navigateExternalHash(
      target: ResolvedPathname,
    ): Promise<void> {
      const seq = ++navSeq
      const currentMatchSeq = matchSeq
      let matched: Awaited<ReturnType<typeof match>>
      try {
        matched = await match(target)
      } catch {
        if (seq === navSeq && currentMatchSeq === matchSeq) {
          getInvitationToken().clear()
          unmatchedHash = true
        }
        return
      }
      if (seq !== navSeq || currentMatchSeq !== matchSeq) return
      if (!matched) {
        getInvitationToken().clear()
        unmatchedHash = true
        return
      }
      if (!unmatchedHash && isCurrentRouteUrl(target)) {
        await gotoTracked(target, seq, { replace: true })
        return
      }
      // Stamp the browser-pushed `state: null` entry as a bridge carrying the last
      // SvelteKit `historyIndex`, then let `goto(target)` push its own real SvelteKit
      // entry with `historyIndex + 1`. `window.location.hash` stays on `target`
      // continuously with zero rewind, and later Back / Forward traversals skip the
      // bridge in the direction of travel.
      window.history.replaceState(
        { [EXTERNAL_BRIDGE_KEY]: lastKitIndex },
        "",
        window.location.href,
      )
      unmatchedHash = false
      await gotoTracked(target, seq)
    }

    function hopBridge(bridgeFromIndex: number): void {
      navSeq += 1
      if (lastKitIndex > bridgeFromIndex) {
        lastKitIndex = bridgeFromIndex
        window.history.back()
      } else {
        window.history.forward()
      }
    }

    function stripInvitationHash(address: string): ResolvedPathname | null {
      const taken = takeInvitationToken(address)
      if (!taken) return null
      const canonical = canonicalInvitationAddress(taken.rest)
      window.history.replaceState(window.history.state, "", `#${canonical}`)
      if (isApiMode) {
        getInvitationToken().hold(taken.token)
      }
      return resolveHashAddress(canonical)
    }

    const handleHashPopState = (event: PopStateEvent) => {
      const kitIndex = getKitHistoryIndex(event.state)
      if (kitIndex !== null) {
        lastKitIndex = kitIndex
        navSeq += 1
        unmatchedHash = false
        return
      }

      const bridgeFromIndex = getExternalBridgeIndex(event.state)
      if (bridgeFromIndex !== null) {
        event.stopImmediatePropagation()
        hopBridge(bridgeFromIndex)
        return
      }

      event.stopImmediatePropagation()

      const hash = window.location.hash
      if (hash.startsWith("#/")) {
        const address = hash.slice(1)
        const target =
          stripInvitationHash(address) ?? resolveHashAddress(address)
        void navigateExternalHash(target)
        return
      }

      const rawFragment = hash.startsWith("#") ? hash.slice(1) : hash
      const fragment = safeDecodeFragment(rawFragment)
      const anchor = fragment ? document.getElementById(fragment) : null
      if (anchor) {
        navSeq += 1
        scrollAndFocusFragment(anchor)
        return
      }

      void navigateExternalHash(resolveHashAddress(rawFragment))
    }

    window.addEventListener("popstate", handleHashPopState, { capture: true })
    return () => {
      navSeq += 1
      window.removeEventListener("popstate", handleHashPopState, {
        capture: true,
      })
    }
  })

  return {
    get unmatchedHash() {
      return unmatchedHash
    },
  }
}
