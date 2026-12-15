import {
  createQuery,
  useQueryClient,
  type CreateQueryResult,
} from "@tanstack/svelte-query"
import { untrack } from "svelte"

import type { Member } from "@/domain/members/member"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import {
  refusedRead,
  useSessionCheck,
} from "@/features/auth/use-session-check.svelte.ts"
import { useTenantPermission } from "@/features/auth/use-tenant-permission.svelte.ts"

import { forgetManagement, useMembersKeys } from "./members-queries.svelte.ts"
import { useMembersRepository } from "./members-repository-context.svelte.ts"

export interface MemberDirectory {
  /** The tenant's active members, read while connected. */
  readonly members: CreateQueryResult<Member[]>
  /**
   * Whether to show what only a member who may manage members sees (ADR-019 Option 9):
   * only while the session is connected and claims `members:manage`, and the API's
   * latest answer gave each member's management details.
   */
  readonly manages: boolean
  /** An open panel survives expiry for the same person. */
  readonly holdsManagement: boolean
}

/** Whether the API answered with management details: `undefined` with no member read. */
function answeredManaged(members: readonly Member[] | undefined) {
  if (members === undefined || members.length === 0) return undefined
  return members.every(({ management }) => management !== null)
}

/**
 * A tenant's member directory (STY-178, API mode only). Management details show only
 * while the session is connected and it and the API agree the member may manage
 * members. Where they disagree, or the API refuses the read, the session is checked
 * again (STY-113 D15), and a session that gains or loses `members:manage` reads the
 * members again, so what shows follows the role: the details hide as soon as the
 * session loses it or expires.
 */
export function useMemberDirectory(
  tenantSlug: string | (() => string),
): MemberDirectory {
  const getSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug
  const repository = useMembersRepository(getSlug)
  const keys = useMembersKeys(getSlug)
  const auth = useAuth()
  const claims = useTenantPermission(getSlug, "members:manage")
  const queryClient = useQueryClient()

  const connected = $derived(auth.state.status === "connected")

  const members = createQuery(() => {
    const repo = repository.current
    return {
      queryKey: keys.current.list(),
      queryFn: ({ signal }) => {
        if (!repo) throw new Error("No members outside a tenant")
        return repo.listMembers({ signal })
      },
      enabled: connected && repo !== null,
    }
  })

  const answered = $derived(answeredManaged(members.data))
  const refused = $derived(refusedRead(members.error))
  const disagrees = $derived(
    connected &&
      (refused || (answered !== undefined && answered !== claims.current)),
  )

  useSessionCheck(() => ({
    due: disagrees,
    answeredAt: members.dataUpdatedAt,
    failedAt: members.errorUpdatedAt,
  }))

  $effect(() => {
    if (answered === false || refused) {
      forgetManagement(queryClient, keys.current)
    }
  })

  let claimedBefore = untrack(() => ({
    tenantSlug: getSlug(),
    claims: claims.current,
  }))
  $effect(() => {
    const slug = getSlug()
    const currentClaims = claims.current
    const before = claimedBefore
    claimedBefore = { tenantSlug: slug, claims: currentClaims }
    if (before.tenantSlug === slug && before.claims !== currentClaims) {
      void queryClient.invalidateQueries({ queryKey: keys.current.list() })
    }
  })

  const holdsManagement = $derived(
    claims.current && !refused && answered === true,
  )

  return {
    members,
    get holdsManagement() {
      return holdsManagement
    },
    get manages() {
      return connected && holdsManagement
    },
  }
}
