import { heldApiSessionOf, type AuthState } from "@/domain/auth/auth-client"
import {
  canonicalInvitationAddress,
  createInvitationTokenStore,
  takeInvitationToken,
  type InvitationTokenStore,
} from "@/features/auth/invitation-token"
import type { AppRouteContext } from "@/features/auth/route-context"

import { composeApp, type AppServices } from "./composition"
import type { AppConfig } from "./config"

export type { AppServices } from "./composition"

/**
 * The running editor's singleton services and route context: built once in
 * `src/hooks.client.ts` `init()` before SvelteKit's router starts, or swapped per test
 * by `renderWithProviders`.
 */
export interface AppRuntime {
  readonly services: AppServices
  readonly invitationToken: InvitationTokenStore
  readonly routeContext: AppRouteContext
  /**
   * Subscribes to API-mode session changes that could move the tab (`whereKey`). If one
   * already happened before the root layout mounted, fires `onChange` immediately.
   */
  readonly subscribeRouteRefresh: (onChange: () => void) => () => void
  /** Releases the runtime's own auth subscription (used by tests on teardown). */
  readonly dispose: () => void
}

/**
 * What decides where a tab may be (`features/auth/route-guards.ts`): the status, the
 * person and their tenants. An extension or a slid expiry changes none of it.
 */
function whereKey(state: AuthState): string {
  const session = heldApiSessionOf(state)
  return [
    state.status,
    session?.personId ?? "",
    ...(session?.memberships.map((each) => each.tenantSlug) ?? []),
  ].join(" ")
}

/**
 * Wraps composed services and an invitation token store into a runtime that tracks
 * session-driven route re-evaluation in API mode from the moment it is created (STY-109
 * D10, D14). Sheets mode's routes do not depend on the session (S5).
 */
export function createAppRuntime(
  services: AppServices,
  invitationToken: InvitationTokenStore = createInvitationTokenStore(),
): AppRuntime {
  const routeContext: AppRouteContext = {
    auth: services.authClient,
    heldState: services.heldState,
    invitationToken,
  }

  let refreshListener: (() => void) | null = null
  let pendingRefresh = false
  let where = whereKey(services.authClient.getSnapshot())

  const unsubscribeAuth =
    services.authClient.mode === "api"
      ? services.authClient.subscribe(() => {
          const next = whereKey(services.authClient.getSnapshot())
          if (next === where) return
          where = next
          if (refreshListener) {
            refreshListener()
          } else {
            pendingRefresh = true
          }
        })
      : undefined

  return {
    services,
    invitationToken,
    routeContext,
    subscribeRouteRefresh(onChange) {
      if (services.authClient.mode !== "api") return () => undefined
      refreshListener = onChange
      if (pendingRefresh) {
        pendingRefresh = false
        onChange()
      }
      return () => {
        if (refreshListener === onChange) {
          refreshListener = null
        }
      }
    },
    dispose() {
      refreshListener = null
      pendingRefresh = false
      unsubscribeAuth?.()
    },
  }
}

let currentRuntime: AppRuntime | null = null

/** Replaces the active runtime; tests pass their isolated runtime before routing. */
export function setAppRuntime(runtime: AppRuntime | null): void {
  currentRuntime = runtime
}

/** Clears the active runtime only when it is still `expected` (safe across overlapping tests). */
export function clearAppRuntime(expected: AppRuntime): void {
  if (currentRuntime === expected) {
    currentRuntime = null
  }
}

/**
 * Strips an invitation link's token from `window.location.hash` before SvelteKit's router
 * reads `location.href`, holding it in memory in API mode alone (STY-112 D5, D15, D16),
 * and composes the browser's singleton runtime. Called once from `src/hooks.client.ts`.
 */
export function initBrowserRuntime(config?: AppConfig): AppRuntime {
  const taken = takeInvitationToken(window.location.hash.replace(/^#/, ""))
  if (taken) {
    window.history.replaceState(
      window.history.state,
      "",
      `#${canonicalInvitationAddress(taken.rest)}`,
    )
  }
  const services = composeApp(config)
  const invitationToken = createInvitationTokenStore()
  if (taken && services.authClient.mode === "api") {
    invitationToken.hold(taken.token)
  }
  const runtime = createAppRuntime(services, invitationToken)
  setAppRuntime(runtime)
  return runtime
}

/** Returns the active runtime, initializing the browser singleton if none has been set yet. */
export function getAppRuntime(): AppRuntime {
  if (currentRuntime === null) {
    return initBrowserRuntime()
  }
  return currentRuntime
}
