import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Member } from "@/domain/members/member"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"

import { refetch, refetchAssignments } from "./member-write-cache"
import type { Bound, MemberWriteDeps } from "./member-write-types"

/** Checks the session; then the person's membership of the bound tenant, if any. */
export async function checkOwnMembership(deps: MemberWriteDeps, bound: Bound) {
  await deps.auth.refreshSession()
  return heldApiSessionOf(deps.auth.getSnapshot())?.memberships.find(
    (membership) => membership.tenantSlug === bound.tenantSlug,
  )
}

/**
 * After the person's own role changed: check the session before any read (D15), then
 * read their roadmaps and the assignments again. Losing `members:manage` (`member`
 * answered with no management) forgets the Admin lists and redacts the directory even
 * if the check failed.
 */
export async function settleOwnRole(
  deps: MemberWriteDeps,
  bound: Bound,
  member: Member | null,
) {
  const own = await checkOwnMembership(deps, bound)
  if (bound.scope.letGo()) return
  void deps.client.invalidateQueries({
    queryKey: roadmapKeysFor(bound.tenantSlug).list(),
  })
  await refetchAssignments(deps, bound)
  const manages =
    member === null
      ? own?.permissions.includes("members:manage")
      : member.management !== null
  if (manages === false) deps.refuse(bound.keys)
  else refetch(deps, bound, bound.keys.list())
}

/**
 * After the person's own removal may have landed: notes the leave, checks the session,
 * and says whether the tab is to leave the tenant, which then confirms it (D14). One
 * the API `answered` stays noted when the check fails or is overtaken, so whichever
 * check drops the tenant confirms the leave; the Admin lists go meanwhile (D15).
 */
export async function leftOnCheck(
  deps: MemberWriteDeps,
  bound: Bound,
  answered: boolean,
): Promise<boolean> {
  const callOff = deps.heldState.noteLeaving(
    bound.tenantSlug,
    bound.organisation,
  )
  if (!(await checkOwnMembership(deps, bound))) return true
  if (!answered) callOff()
  else if (!bound.scope.letGo()) deps.refuse(bound.keys)
  return false
}
