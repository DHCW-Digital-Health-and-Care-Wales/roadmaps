import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useRef } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Member } from "@/domain/members/member"
import { tenantQueryKey } from "@/features/auth/auth-scoped-queries"
import { useAuth } from "@/features/auth/use-auth"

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
    roles: () => [...all, "roles"] as const,
    invitations: () => [...all, "invitations"] as const,
  }
}

export type MembersKeys = ReturnType<typeof membersKeysFor>

/** `membersKeysFor(tenantSlug)`, the same while the tenant stays the same. */
export function useMembersKeys(tenantSlug: string): MembersKeys {
  return useMemo(() => membersKeysFor(tenantSlug), [tenantSlug])
}

/** A session check can report a demotion after the Admin leaves Members. */
export function useForgetLostManagement() {
  const client = useQueryClient()
  const memberships = heldApiSessionOf(useAuth().state)?.memberships
  const previousRef = useRef(memberships)
  useEffect(() => {
    const before = previousRef.current
    previousRef.current = memberships
    if (!before || !memberships) return
    for (const { tenantSlug, permissions } of memberships) {
      if (
        !permissions.includes("members:manage") &&
        before.some(
          (old) =>
            old.tenantSlug === tenantSlug &&
            old.permissions.includes("members:manage"),
        )
      )
        forgetManagement(client, membersKeysFor(tenantSlug), false)
    }
  }, [client, memberships])
}

/** A refusal is authoritative even if /me is unavailable (STY-113 D15).
 * Redact a cached positive answer too, until a fresh directory read grants access.
 */
export function forgetManagement(
  client: QueryClient,
  keys: MembersKeys,
  redact = true,
) {
  client.removeQueries({ queryKey: keys.invitations() })
  client.removeQueries({ queryKey: keys.roles() })
  const queryKey = keys.list()
  const members = client.getQueryData<Member[]>(queryKey)
  if (redact && members?.some((member) => member.management !== null)) {
    void client.cancelQueries({ queryKey })
    client.setQueryData(
      queryKey,
      members.map((member) => ({ ...member, management: null })),
    )
  }
  // This can itself be a members response. Don't start a loop of refused reads.
  void client.invalidateQueries({ queryKey, refetchType: "none" })
}
