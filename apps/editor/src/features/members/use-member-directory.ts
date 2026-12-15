import {
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query"
import { useEffect, useRef } from "react"

import type { Member } from "@/domain/members/member"
import { useAuth } from "@/features/auth/use-auth"
import { refusedRead, useSessionCheck } from "@/features/auth/use-session-check"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { forgetManagement, membersKeysFor } from "./members-queries"
import { useMembersRepository } from "./members-repository-context"

export interface MemberDirectory {
  /** The tenant's active members, read while connected. */
  readonly members: UseQueryResult<Member[]>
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
export function useMemberDirectory(tenantSlug: string): MemberDirectory {
  const repository = useMembersRepository(tenantSlug)
  const connected = useAuth().state.status === "connected"
  const claims = useTenantPermission(tenantSlug, "members:manage")
  const queryClient = useQueryClient()
  // Built after the preceding hooks (right before `keys.list()`) so `keys`' mutable range
  // does not span a hook call; otherwise React Compiler leaves `keys` uncached and re-runs
  // the purge effect on every render.
  const keys = membersKeysFor(tenantSlug)

  const members = useQuery({
    queryKey: keys.list(),
    queryFn: ({ signal }) => {
      if (!repository) throw new Error("No members outside a tenant")
      return repository.listMembers({ signal })
    },
    enabled: connected && repository !== null,
  })

  const answered = answeredManaged(members.data)
  const refused = refusedRead(members.error)
  const disagrees =
    connected && (refused || (answered !== undefined && answered !== claims))
  useSessionCheck(disagrees, members.dataUpdatedAt, members.errorUpdatedAt)

  useEffect(() => {
    if (answered === false || refused) forgetManagement(queryClient, keys)
  }, [queryClient, keys, answered, refused])

  const claimedRef = useRef({ tenantSlug, claims })
  useEffect(() => {
    const before = claimedRef.current
    claimedRef.current = { tenantSlug, claims }
    if (before.tenantSlug === tenantSlug && before.claims !== claims) {
      void queryClient.invalidateQueries({ queryKey: keys.list() })
    }
  }, [tenantSlug, claims, keys, queryClient])

  const holdsManagement = claims && !refused && answered === true
  return {
    members,
    holdsManagement,
    manages: connected && holdsManagement,
  }
}
