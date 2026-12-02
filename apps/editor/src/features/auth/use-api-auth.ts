import { use, useSyncExternalStore } from "react"

import type { ApiAuthClient, SignInProviders } from "@/domain/auth/auth-client"

import { AuthContext } from "./auth-context"

/**
 * API mode's own actions (sign in with a return path, check the session, sign out
 * everywhere), beside `useAuth()`'s state. Only for a component API mode alone renders: it
 * throws in Sheets mode.
 */
export function useApiAuth(): ApiAuthClient {
  const client = use(AuthContext)
  if (client?.mode !== "api") {
    throw new Error("useApiAuth must be used within an API mode AuthProvider")
  }
  return client
}

/** The sign-in providers the API enables, re-rendering on change (STY-123). API mode only. */
export function useSignInProviders(): SignInProviders {
  const { subscribeProviders, getProviders } = useApiAuth()
  return useSyncExternalStore(subscribeProviders, getProviders)
}
