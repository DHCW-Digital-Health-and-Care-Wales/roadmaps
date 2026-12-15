import { getContext, setContext } from "svelte"

import type { AuthClient } from "@/domain/auth/auth-client"

const AUTH_CONTEXT_KEY = Symbol("AuthContext")

/** Provides the auth client to descendant components. */
export function provideAuth(client: AuthClient): AuthClient {
  return setContext(AUTH_CONTEXT_KEY, client)
}

/** Reads the auth client from context, or `undefined` outside `provideAuth()`. */
export function getAuthContext(): AuthClient | undefined {
  return getContext<AuthClient | undefined>(AUTH_CONTEXT_KEY)
}
