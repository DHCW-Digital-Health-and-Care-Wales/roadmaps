import {
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query"
import { useEffect, useRef } from "react"

import type { Member } from "@/domain/members/member"
import { useApiAuth } from "@/features/auth/use-api-auth"
import { useAuth } from "@/features/auth/use-auth"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"
import { isAppError } from "@/lib/errors"

import { forgetManagement, useMembersKeys } from "./members-queries"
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

/** Whether the API refused the latest read: the person's access may have changed. */
function refusedRead(error: Error | null) {
  return (
    isAppError(error) &&
    (error.kind === "forbidden" || error.kind === "not-found")
  )
}

/**
 * A tenant's member directory (STY-178, API mode only). Management details show only
 * while the session is connected and it and the API agree the member may manage
 * members. Where they disagree, or the API refuses the read, the session is checked
 * again (STY-113 D15), and a session that gains or loses `members:manage` reads the
 * members again, so what shows follows the role: the details hide at once once the
 * session loses it or expires.
 */
export function useMemberDirectory(tenantSlug: string): MemberDirectory {
  const repository = useMembersRepository(tenantSlug)
  const keys = useMembersKeys(tenantSlug)
  const connected = useAuth().state.status === "connected"
  const { refreshSession } = useApiAuth()
  const claims = useTenantPermission(tenantSlug, "members:manage")
  const queryClient = useQueryClient()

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
  // Each answer checks again, even one equal to the last (whose data keeps its
  // identity), so a session check that failed is retried by the next read.
  useEffect(() => {
    if (disagrees) void refreshSession()
  }, [disagrees, members.dataUpdatedAt, members.errorUpdatedAt, refreshSession])

  useEffect(() => {
    if (answered === false || refused)
      forgetManagement(queryClient, keys, false)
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
