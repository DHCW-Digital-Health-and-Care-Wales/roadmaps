import { zAuthProvidersResponse } from "@roadmaps/api-types"

import type {
  IdentityProvider,
  SignInProvider,
} from "@/domain/auth/api-session"
import type { SignInProviders } from "@/domain/auth/auth-client"
import { createExternalStore } from "@/lib/external-store"

import type { ApiHttpClient } from "../api-http-client"

/** Enabled sign-in providers store, kept apart from `AuthState` (STY-123). */
export interface ApiAuthProviders {
  readonly getProviders: () => SignInProviders
  readonly subscribeProviders: (listener: () => void) => () => void
  readonly refreshProviders: () => Promise<void>
  /** Returns `provider` as a sign-in provider when the API currently enables it. */
  readonly findEnabled: (
    provider: IdentityProvider | undefined,
  ) => SignInProvider | undefined
  readonly dispose: () => void
}

/**
 * Fetches and holds the sign-in providers enabled by the API (`GET /api/v1/auth/providers`).
 * Only the latest in-flight read updates the store, and disposal freezes it.
 */
export function createApiAuthProviders(http: ApiHttpClient): ApiAuthProviders {
  const store = createExternalStore<SignInProviders>({ status: "loading" })
  /** The latest read of the providers; an older one's answer is ignored. */
  let latestRead = 0
  let disposed = false

  async function refreshProviders(): Promise<void> {
    if (disposed) return
    const read = (latestRead += 1)
    const isCurrent = () => !disposed && read === latestRead
    store.setSnapshot({ status: "loading" })
    let next: SignInProviders
    try {
      // Public: the sign-in page asks before anyone is signed in.
      const { providers } = await http.get(
        "/auth/providers",
        zAuthProvidersResponse,
        { access: "public", activity: false },
      )
      next =
        providers.length === 0
          ? { status: "unavailable" }
          : { status: "loaded", providers }
    } catch {
      next = { status: "unavailable" }
    }
    if (isCurrent()) store.setSnapshot(next)
  }

  function findEnabled(
    provider: IdentityProvider | undefined,
  ): SignInProvider | undefined {
    const snapshot = store.getSnapshot()
    if (snapshot.status !== "loaded" || provider === undefined) return undefined
    return snapshot.providers.find(({ id }) => id === provider)?.id
  }

  return {
    getProviders: store.getSnapshot,
    subscribeProviders: store.subscribe,
    refreshProviders,
    findEnabled,
    dispose() {
      disposed = true
    },
  }
}
