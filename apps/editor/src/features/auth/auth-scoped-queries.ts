import type { QueryClient } from "@tanstack/svelte-query"

import { apiSessionOf, type AuthClient } from "@/domain/auth/auth-client"

/**
 * Root of every query key whose data was fetched with the user's authorisation. Feature
 * query keys extend it (e.g. `[...authScopedQueryKey, "roadmaps"]`), so disconnecting can
 * drop all of them at once.
 */
export const authScopedQueryKey = ["auth-scoped"] as const

/**
 * The root of everything read from one tenant: its roadmaps and its members alike. A
 * sign-out drops it with the rest, and so does the tenant's removal from the session
 * (STY-109 D12, STY-113 D10).
 */
export function tenantQueryKey(tenantSlug: string) {
  return [...authScopedQueryKey, "tenant", tenantSlug] as const
}

/** Forgets all data fetched with the session. Wired to the auth client's disconnect. */
export function removeAuthScopedQueries(queryClient: QueryClient): void {
  queryClient.removeQueries({ queryKey: authScopedQueryKey })
}

/**
 * The session's identity, for the query client's `currentSession`, and none while not
 * connected. In Sheets mode each connect or renewal (a new token) gives a new one. In API
 * mode it is the person and their sign-in, which an extension or activity sliding
 * `expiresAt` leaves alone, so a write's 401 after either still expires the session (D12).
 */
export function currentAuthSession(
  authClient: Pick<AuthClient, "getSnapshot">,
): number | string | null {
  const snapshot = authClient.getSnapshot()
  if (snapshot.status !== "connected") return null
  const session = apiSessionOf(snapshot)
  return session
    ? `${session.personId}:${String(session.signedInAt)}`
    : snapshot.expiresAt
}

/**
 * When a session ends without a disconnect (it expired), keeps its data on screen but
 * marks it stale, so reconnecting refetches it even within `staleTime`. Returns the
 * unsubscribe function. Wired once, next to `removeAuthScopedQueries`.
 */
export function invalidateAuthScopedQueriesOnSessionEnd(
  authClient: Pick<AuthClient, "getSnapshot" | "subscribe">,
  queryClient: QueryClient,
): () => void {
  let wasConnected = authClient.getSnapshot().status === "connected"
  return authClient.subscribe(() => {
    const connected = authClient.getSnapshot().status === "connected"
    if (wasConnected && !connected) void markSessionDataStale(queryClient)
    wasConnected = connected
  })
}

async function markSessionDataStale(queryClient: QueryClient): Promise<void> {
  const filters = { queryKey: authScopedQueryKey }
  // Requests still carrying the old token are abandoned first (cached data is kept): a
  // late success would mark the data fresh again, and a late 401 would expire the next
  // session. Cancelling reverts their state, so it must precede the invalidation.
  await queryClient.cancelQueries(filters)
  await queryClient.invalidateQueries({ ...filters, refetchType: "none" })
}
