import type { AuthClient, AuthState } from "@/domain/auth/auth-client"
import type { HeldState } from "@/features/roadmaps/editing/held-state"
import type { KeptSearch } from "@/features/search/kept-search"

import type { InvitationTokenStore } from "./invitation-token"

/**
 * What every route's `beforeLoad` reads (ADR-004's router, STY-109 D16): the auth client,
 * whose state decides where a tab may be, what the tab holds for its session, the search it
 * keeps while someone signs in (STY-321), and the token an invitation link carried in
 * (STY-112 D15).
 */
export interface AppRouteContext {
  readonly auth: AuthClient
  readonly heldState: HeldState
  readonly keptSearch: KeptSearch
  readonly invitationToken: InvitationTokenStore
}

/**
 * The state once the startup session check has answered: at once, unless it is still
 * `initializing` (STY-109 D16), with no new method on the auth client.
 */
export function settledAuthState(
  auth: Pick<AuthClient, "getSnapshot" | "subscribe">,
): Promise<AuthState> {
  const now = auth.getSnapshot()
  if (now.status !== "initializing") return Promise.resolve(now)
  return new Promise((resolve) => {
    const stop = auth.subscribe(() => {
      const next = auth.getSnapshot()
      if (next.status === "initializing") return
      stop()
      resolve(next)
    })
  })
}
