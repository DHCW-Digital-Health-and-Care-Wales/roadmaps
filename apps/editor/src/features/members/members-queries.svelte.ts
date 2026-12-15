import { useQueryClient, type QueryClient } from "@tanstack/svelte-query"
import { untrack } from "svelte"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Member } from "@/domain/members/member"
import { tenantQueryKey } from "@/features/auth/auth-scoped-queries"
import { useApiAuth } from "@/features/auth/use-api-auth.svelte.ts"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"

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

/** The mutation key all of a tenant's member and invitation writes share (STY-113 D11). */
export function membersWriteKey(tenantSlug: string) {
  return ["members-write", tenantSlug] as const
}

/** `membersKeysFor(tenantSlug)`, memoised while the tenant stays the same. */
export function useMembersKeys(tenantSlug: string | (() => string)): {
  readonly current: MembersKeys
} {
  const getSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug
  const slug = $derived(getSlug())
  const keys = $derived(membersKeysFor(slug))
  return {
    get current() {
      return keys
    },
  }
}

/** A session check can report a demotion or a removal after the Admin leaves Members. */
export function useForgetLostManagement() {
  const client = useQueryClient()
  const auth = useAuth()
  let previous = untrack(() => heldApiSessionOf(auth.state)?.memberships)
  $effect(() => {
    const memberships = heldApiSessionOf(auth.state)?.memberships
    const before = previous
    previous = memberships
    if (!before || !memberships || before === memberships) return
    for (const { tenantSlug, permissions } of before) {
      if (!permissions.includes("members:manage")) continue
      const now = memberships.find((each) => each.tenantSlug === tenantSlug)
      // Leave the rest of a tenant gone from the session to its route guard and held
      // state (held-state.ts), which also discard its unsent edits.
      if (!now)
        client.removeQueries({ queryKey: membersKeysFor(tenantSlug).all })
      else if (!now.permissions.includes("members:manage"))
        forgetManagement(client, membersKeysFor(tenantSlug))
    }
  })
}

/** Drop Admin-only lists and mark the directory stale without looping on a refusal. */
export function forgetManagement(client: QueryClient, keys: MembersKeys) {
  client.removeQueries({ queryKey: keys.invitations() })
  client.removeQueries({ queryKey: keys.roles() })
  void client.invalidateQueries({ queryKey: keys.list(), refetchType: "none" })
}

/**
 * A refused management read or write overrides the last members answer (D15).
 * Redact it even if /me fails. A mounted directory checks the session on that
 * disagreement. A late write can also be refused after navigating away.
 */
export function useManagementRefusal() {
  const client = useQueryClient()
  const apiAuth = useApiAuth()
  return (keys: MembersKeys) => {
    const queryKey = keys.list()
    const members = client.getQueryData<Member[]>(queryKey)
    const active = client.getQueryCache().find({ queryKey })?.isActive()
    const redacting = members?.some((member) => member.management !== null)
    if (members && redacting) {
      void client.cancelQueries({ queryKey })
      client.setQueryData(
        queryKey,
        members.map((member) => ({ ...member, management: null })),
      )
    }
    forgetManagement(client, keys)
    if (!active || !redacting) void apiAuth.refreshSession()
  }
}
