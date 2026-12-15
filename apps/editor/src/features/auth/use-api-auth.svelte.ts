import type { ApiAuthClient, SignInProviders } from "@/domain/auth/auth-client"
import {
  fromExternalStore,
  type ReactiveSnapshot,
} from "@/lib/from-external-store.svelte.ts"

import { getAuthContext } from "./auth-context.svelte.ts"

/**
 * API mode's own actions (sign in with a return path, check the session, sign out
 * everywhere), beside `useAuth()`'s state. Only for a component API mode alone renders: it
 * throws in Sheets mode.
 */
export function useApiAuth(): ApiAuthClient {
  const client = getAuthContext()
  if (client?.mode !== "api") {
    throw new Error(
      "useApiAuth must be used in API mode within AppProviders (after provideAuth)",
    )
  }
  return client
}

/** The sign-in providers the API enables, updating reactively on change (STY-123). API mode only. */
export function useSignInProviders(): ReactiveSnapshot<SignInProviders> {
  const { subscribeProviders, getProviders } = useApiAuth()
  return fromExternalStore(subscribeProviders, getProviders)
}
