import {
  withLeadWrites,
  type RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"

import type { Bound, MemberWriteDeps } from "./member-write-types"

/** Reads `queryKeys` again, unless a check since the answer let the tenant go. */
export function refetch(
  deps: MemberWriteDeps,
  bound: Bound,
  ...queryKeys: (readonly unknown[])[]
) {
  if (bound.scope.letGo()) return
  for (const queryKey of queryKeys)
    void deps.client.invalidateQueries({ queryKey })
}

/**
 * Reads `queryKey` again after a write. A first read without data joins one in flight,
 * so cancel its pre-write answer first.
 */
async function refetchAfterWrite(
  deps: MemberWriteDeps,
  bound: Bound,
  queryKey: readonly unknown[],
) {
  if (bound.scope.letGo()) return
  await deps.client.cancelQueries({ queryKey })
  refetch(deps, bound, queryKey)
}

export function refetchInvitations(deps: MemberWriteDeps, bound: Bound) {
  return refetchAfterWrite(deps, bound, bound.keys.invitations())
}

/** The bound tenant's assignments, which a role change or removal may end. */
export function refetchAssignments(deps: MemberWriteDeps, bound: Bound) {
  return refetchAfterWrite(deps, bound, assignmentKeysFor(bound.tenantSlug))
}

/**
 * Reads `queryKeys` again, a read under way included, and waits for those shown, so
 * what the open panel shows next is what the API holds after the write.
 */
export async function readAgainNow(
  deps: MemberWriteDeps,
  bound: Bound,
  ...queryKeys: (readonly unknown[])[]
) {
  if (bound.scope.letGo()) return
  await Promise.all(
    queryKeys.map((queryKey) => deps.client.invalidateQueries({ queryKey })),
  )
}

/**
 * Holds a role change's answer in the members read so far, as it lands, so a read
 * after it that fails leaves the panel on the role the API gave, never taken for
 * another Admin's change, while a read that answers later still stands (D7).
 */
export function holdRole(deps: MemberWriteDeps, bound: Bound, member: Member) {
  if (bound.scope.letGo()) return
  deps.client.setQueryData<Member[]>(bound.keys.list(), (read) =>
    read?.map((each) =>
      each.personId === member.personId ? { ...each, role: member.role } : each,
    ),
  )
}

/**
 * Holds an assignment write's answer in the assignments read so far, as it lands, so a
 * read after it that fails leaves Save changes retrying only what is left (D7).
 */
export function holdWrite(
  deps: MemberWriteDeps,
  bound: Bound,
  member: Member,
  write: "assign" | "unassign",
  roadmap: Roadmap,
) {
  if (bound.scope.letGo()) return
  deps.client.setQueryData<RoadmapAssignments>(
    assignmentKeysFor(bound.tenantSlug),
    (read) =>
      read &&
      withLeadWrites(
        read,
        member,
        write === "assign" ? [roadmap] : [],
        write === "unassign" ? [roadmap] : [],
      ),
  )
}

/** Whether the members, read again now, still list `member`; yes if the read fails. */
export async function stillListed(
  deps: MemberWriteDeps,
  bound: Bound,
  member: Member,
) {
  try {
    const members = await deps.client.query({
      queryKey: bound.keys.list(),
      queryFn: ({ signal }) => bound.repository.listMembers({ signal }),
      staleTime: 0,
      retry: false,
    })
    return members.some((each) => each.personId === member.personId)
  } catch {
    return true
  }
}
