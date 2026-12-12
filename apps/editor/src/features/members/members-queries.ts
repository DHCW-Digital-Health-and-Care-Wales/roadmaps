import { useMemo } from "react"

import { tenantQueryKey } from "@/features/auth/auth-scoped-queries"

/**
 * Query keys for a tenant's members, under the tenant's root (STY-113 D10), so a
 * sign-out and the tenant's removal from the session drop the emails and sign-ins read
 * with them, as they drop its roadmaps.
 */
export function membersKeysFor(tenantSlug: string) {
  const all = [...tenantQueryKey(tenantSlug), "members"] as const
  return {
    all,
    list: () => [...all, "list"] as const,
  }
}

export type MembersKeys = ReturnType<typeof membersKeysFor>

/** `membersKeysFor(tenantSlug)`, the same while the tenant stays the same. */
export function useMembersKeys(tenantSlug: string): MembersKeys {
  return useMemo(() => membersKeysFor(tenantSlug), [tenantSlug])
}
