import { createQuery } from "@tanstack/svelte-query"

import { AppError } from "@/lib/errors"

import type { InvitationTokenStore } from "./invitation-token"
import { useApiAuth } from "./use-api-auth.svelte.ts"

/**
 * Looks up the held invitation token by its store sequence number (STY-112 D11, D15):
 * the query key is `["invitation-lookup", seq]`, NEVER the raw token, which only the
 * query function reads from memory, and `gcTime: 0` keeps nothing once the page lets go
 * of it.
 */
export function useInvitationLookup(
  getSeq: () => number,
  tokens: InvitationTokenStore,
) {
  const { lookupInvitation } = useApiAuth()
  return createQuery(() => ({
    queryKey: ["invitation-lookup", getSeq()] as const,
    queryFn: ({ signal }) => {
      const token = tokens.read()
      // Spent or let go of meanwhile: nothing is left to look up.
      if (token === null) return Promise.reject(new AppError("not-found"))
      return lookupInvitation(token, { signal })
    },
    gcTime: 0,
    // An invitation's preview changes only by being used, which accepting finds out.
    staleTime: Number.POSITIVE_INFINITY,
  }))
}
