import type { AuthClient, AuthMode, AuthState } from "@/domain/auth/auth-client"
import { fromExternalStore } from "@/lib/from-external-store.svelte.ts"

import { getAuthContext } from "./auth-context.svelte.ts"

export interface UseAuthResult {
  /** Google Sheets or the API, fixed for the build. */
  readonly mode: AuthMode
  /** Reactive auth snapshot; reading it tracks changes in Svelte templates and runes. */
  readonly state: AuthState
  readonly connect: AuthClient["connect"]
  readonly disconnect: AuthClient["disconnect"]
  readonly reportUnauthenticated: AuthClient["reportUnauthenticated"]
}

/**
 * The auth state, updating reactively on change, and stable actions. `connect` must run
 * synchronously in a click handler so the browser does not block the popup (ADR-003).
 */
export function useAuth(): UseAuthResult {
  const client = getAuthContext()
  if (!client) {
    throw new Error(
      "useAuth must be used within AppProviders (after provideAuth)",
    )
  }

  const snapshot = fromExternalStore(client)
  return {
    mode: client.mode,
    get state() {
      return snapshot.current
    },
    connect: client.connect,
    disconnect: client.disconnect,
    reportUnauthenticated: client.reportUnauthenticated,
  }
}
