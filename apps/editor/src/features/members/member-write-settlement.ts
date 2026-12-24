import type { QueryClient } from "@tanstack/react-query"

import {
  withLeadWrites,
  type RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf, type ApiAuthClient } from "@/domain/auth/auth-client"
import type {
  Invitation,
  MemberRole,
  RevokeOutcome,
} from "@/domain/members/invitation"
import type {
  Member,
  RemovalOutcome,
  RoleChangeOutcome,
} from "@/domain/members/member"
import { roleChangeWarnings } from "@/domain/members/member-changes"
import type { MembersRepository } from "@/domain/members/members-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import type { HeldState } from "@/features/roadmaps/editing/held-state"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import type { WriteStart } from "@/features/roadmaps/write-hold/write-hold-context"
import type { AppErrorKind } from "@/lib/errors"

import {
  writeAssignments,
  type AssignmentsProblem,
  type AssignmentsWritten,
} from "./assignment-writes"
import type { MembersKeys } from "./members-queries"

/** Changing `member`'s role from `from` (its permissions, when the roles read has them). */
interface RoleChange {
  readonly member: Member
  readonly role: MemberRole
  readonly from: MemberRole | undefined
}

/**
 * A change to one member or invitation: revoking an invitation (dismissing it once
 * expired), saving `Manage member` (STY-169 D7), or removing a member. A save changes
 * the member's role, unless `role` is `null`, then assigns and unassigns roadmaps, each
 * in the order given.
 */
export type MemberChange =
  | { readonly kind: "revoke"; readonly invitation: Invitation }
  | {
      readonly kind: "access"
      readonly member: Member
      readonly role: MemberRole | null
      readonly from: MemberRole | undefined
      readonly assign: readonly Roadmap[]
      readonly unassign: readonly Roadmap[]
    }
  | { readonly kind: "remove"; readonly member: Member }

/** What the page says once a change has settled, until dismissed or the next change. */
export type MemberNotice =
  | {
      readonly kind: "revoked" | "dismissed" | "notPending" | "invitationGone"
      readonly email: string
    }
  | {
      readonly kind: "roleChanged"
      readonly name: string
      readonly role: MemberRole
      readonly self: boolean
    }
  /** A save that assigned or unassigned roadmaps, and changed the role unless `null`. */
  | {
      readonly kind: "assignmentsSaved"
      readonly name: string
      readonly role: MemberRole | null
      readonly self: boolean
    }
  | { readonly kind: "removed" | "memberGone"; readonly name: string }
  | {
      readonly kind:
        | "unconfirmed"
        | "refresh"
        | "roleUnconfirmed"
        | "dismissFailed"
        | "interrupted"
    }

/**
 * Why the open panel or question stays open: the write failed, the session ended under
 * it, the chosen role has gone, a role change no answer confirmed held back a save's
 * assignment writes (`unconfirmed`), or an assignment write stopped a save. `lastAdmin`
 * replaces it with the 1C2 question.
 */
export type MemberProblem =
  | "failed"
  | "interrupted"
  | "roleMissing"
  | "lastAdmin"
  | "unconfirmed"
  | AssignmentsProblem

/** What a change came to: a page notice, a problem for its panel, or neither. */
export interface MemberChangeResult {
  readonly notice?: MemberNotice
  readonly problem?: MemberProblem
}

/** What a change binds when it starts (D11). */
export interface Bound {
  readonly tenantSlug: string
  readonly organisation: TenantMembership["name"]
  readonly keys: MembersKeys
  readonly repository: MembersRepository
  /** The tenant's assignments, which a save assigns and unassigns through. */
  readonly assignments: RoadmapAssignmentsRepository | null
  readonly scope: WriteStart
  /** The change is to the signed-in person's own membership. */
  readonly self: boolean
}

/** A save's role change that landed, and the member as it answered. */
interface ChangedRole {
  readonly change: RoleChange
  readonly member: Member
}

/** Session-wide capabilities the settlement helpers use without binding them onto mutation variables. */
export interface MemberWriteDeps {
  readonly client: QueryClient
  readonly refuse: (keys: MembersKeys) => void
  readonly auth: ApiAuthClient
  readonly heldState: Pick<HeldState, "noteLeaving">
}

/** Reads `queryKeys` again, unless a check since the answer let the tenant go. */
function refetch(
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

function refetchInvitations(deps: MemberWriteDeps, bound: Bound) {
  return refetchAfterWrite(deps, bound, bound.keys.invitations())
}

/** The bound tenant's assignments, which a role change or removal may end. */
function refetchAssignments(deps: MemberWriteDeps, bound: Bound) {
  return refetchAfterWrite(deps, bound, assignmentKeysFor(bound.tenantSlug))
}

/**
 * Reads `queryKeys` again, a read under way included, and waits for those shown, so
 * what the open panel shows next is what the API holds after the write.
 */
async function readAgainNow(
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
function holdRole(deps: MemberWriteDeps, bound: Bound, member: Member) {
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
function holdWrite(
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
async function stillListed(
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

/** Checks the session; then the person's membership of the bound tenant, if any. */
async function checkOwnMembership(deps: MemberWriteDeps, bound: Bound) {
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
async function settleOwnRole(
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
async function leftOnCheck(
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

type RefusalKind = "forbidden" | "not-found"

/**
 * A save's role change no answer confirmed, which held back its assignment writes
 * (STY-169 D7): the member and assignments read again, waited for, so the panel shows
 * the role the member now has, and keeps the roadmaps chosen to try again.
 */
async function settleRoleUnconfirmed(
  deps: MemberWriteDeps,
  bound: Bound,
): Promise<MemberChangeResult> {
  await readAgainNow(
    deps,
    bound,
    bound.keys.list(),
    assignmentKeysFor(bound.tenantSlug),
  )
  refetch(deps, bound, bound.keys.invitations())
  return { problem: "unconfirmed" }
}

async function settleRevoked(
  deps: MemberWriteDeps,
  invitation: Invitation,
  status: RevokeOutcome["status"],
  bound: Bound,
): Promise<MemberChangeResult> {
  await refetchInvitations(deps, bound)
  if (status === "notPending") refetch(deps, bound, bound.keys.list())
  if (status === "unconfirmed") return { notice: { kind: status } }
  const kind =
    status === "notPending"
      ? status
      : invitation.status === "expired"
        ? "dismissed"
        : "revoked"
  return { notice: { kind, email: invitation.email } }
}

async function settleRoleChanged(
  deps: MemberWriteDeps,
  { member, role, from }: RoleChange,
  outcome: RoleChangeOutcome,
  bound: Bound,
): Promise<MemberChangeResult> {
  const { keys } = bound
  switch (outcome.status) {
    case "lastAdmin":
      refetch(deps, bound, keys.list())
      return { problem: "lastAdmin" }
    case "roleMissing":
      refetch(deps, bound, keys.roles())
      return { problem: "roleMissing" }
    case "unconfirmed":
      if (bound.self) await settleOwnRole(deps, bound, null)
      else await refetchAssignments(deps, bound)
      refetch(deps, bound, keys.list(), keys.invitations())
      return { notice: { kind: "unconfirmed" } }
    case "changed":
      if (bound.self) await settleOwnRole(deps, bound, outcome.member)
      else {
        refetch(deps, bound, keys.list())
        await refetchAssignments(deps, bound)
        if (
          from &&
          roleChangeWarnings(from.permissions, role.permissions)
            .revokesInvitations
        )
          await refetchInvitations(deps, bound)
      }
      return {
        notice: {
          kind: "roleChanged",
          name: member.displayName,
          role,
          self: bound.self,
        },
      }
  }
}

/**
 * After a save's assignment writes, each held as it landed: on success, the
 * role change's own refreshes, then the assignments and roadmaps read again (D7). On a
 * write that didn't land, the save settles only once every list it may have changed
 * is read again, so the checklist's baseline has caught up before Save changes can
 * retry only what is left; a refusal for permission, or one finding nothing, checks
 * the session first, and a member no longer listed closes the panel, as they do when only
 * the replay of an unconfirmed write was refused so (CHO-143 S1).
 */
async function settleAssignmentsWritten(
  deps: MemberWriteDeps,
  change: Extract<MemberChange, { kind: "access" }>,
  changed: ChangedRole | null,
  { saved, failed, refused }: AssignmentsWritten,
  bound: Bound,
): Promise<MemberChangeResult> {
  const { member } = change
  if (changed)
    await settleRoleChanged(
      deps,
      changed.change,
      { status: "changed", member: changed.member },
      bound,
    )
  if (!failed) {
    if (!changed) await refetchAssignments(deps, bound)
    refetch(deps, bound, roadmapKeysFor(bound.tenantSlug).list())
    return {
      notice: {
        kind: "assignmentsSaved",
        name: member.displayName,
        role: changed?.change.role ?? null,
        self: bound.self,
      },
    }
  }
  await readAgainNow(
    deps,
    bound,
    bound.keys.list(),
    assignmentKeysFor(bound.tenantSlug),
    roadmapKeysFor(bound.tenantSlug).list(),
  )
  if (refused) {
    if (!(await checkOwnMembership(deps, bound)) || bound.scope.letGo())
      return {}
    if (refused === "not-found" && !(await stillListed(deps, bound, member)))
      return { notice: { kind: "memberGone", name: member.displayName } }
  }
  return {
    problem: {
      kind: "assignments",
      role: changed?.change.role ?? null,
      saved,
      failed,
    },
  }
}

async function settleRemoved(
  deps: MemberWriteDeps,
  member: Member,
  status: RemovalOutcome["status"],
  bound: Bound,
): Promise<MemberChangeResult> {
  const { keys } = bound
  if (status === "lastAdmin") {
    refetch(deps, bound, keys.list())
    return { problem: "lastAdmin" }
  }
  if (bound.self) {
    if (await leftOnCheck(deps, bound, status === "removed")) return {}
    if (status === "removed") return { notice: { kind: "refresh" } }
  }
  refetch(deps, bound, keys.list(), keys.invitations())
  await refetchAssignments(deps, bound)
  return {
    notice:
      status === "unconfirmed"
        ? { kind: "unconfirmed" }
        : { kind: "removed", name: member.displayName },
  }
}

async function sendAccessChange(
  deps: MemberWriteDeps,
  change: Extract<MemberChange, { kind: "access" }>,
  bound: Bound,
): Promise<() => Promise<MemberChangeResult>> {
  const { member, role, from, assign, unassign } = change
  let changed: ChangedRole | null = null
  if (role) {
    const outcome = await bound.repository.changeMemberRole(
      member.personId,
      role.id,
    )
    const roleChange = { member, role, from }
    const writes = assign.length + unassign.length > 0
    // No answer confirmed the role: keep the panel, and its roadmaps, to try again.
    if (outcome.status === "unconfirmed" && writes && !bound.self)
      return () => settleRoleUnconfirmed(deps, bound)
    // A role that may not edit roadmaps ends them with it (STY-111 D3): no writes.
    if (
      outcome.status !== "changed" ||
      !role.permissions.includes("roadmaps:edit") ||
      !writes
    )
      return () => settleRoleChanged(deps, roleChange, outcome, bound)
    changed = { change: roleChange, member: outcome.member }
    holdRole(deps, bound, outcome.member)
  }
  const written = await writeAssignments({
    repository: bound.assignments,
    member,
    assign,
    unassign,
    letGo: bound.scope.letGo,
    onSaved: (write, roadmap) => {
      holdWrite(deps, bound, member, write, roadmap)
    },
    onUnauthenticated: () => {
      refetch(
        deps,
        bound,
        bound.keys.list(),
        assignmentKeysFor(bound.tenantSlug),
        roadmapKeysFor(bound.tenantSlug).list(),
      )
    },
  })
  return () => settleAssignmentsWritten(deps, change, changed, written, bound)
}

/** Sends `change`, returning how to handle its answer. */
export async function sendMemberChange(
  deps: MemberWriteDeps,
  change: MemberChange,
  bound: Bound,
): Promise<() => Promise<MemberChangeResult>> {
  switch (change.kind) {
    case "revoke": {
      const outcome = await bound.repository.revokeInvitation(
        change.invitation.id,
      )
      return () => settleRevoked(deps, change.invitation, outcome.status, bound)
    }
    case "access":
      return sendAccessChange(deps, change, bound)
    case "remove": {
      const outcome = await bound.repository.removeMember(
        change.member.personId,
      )
      return () => settleRemoved(deps, change.member, outcome.status, bound)
    }
  }
}

async function settleSelfRemovalRefusal(
  deps: MemberWriteDeps,
  bound: Bound,
  kind: RefusalKind,
): Promise<MemberChangeResult> {
  if (await leftOnCheck(deps, bound, kind === "not-found")) return {}
  if (kind === "not-found") return { notice: { kind: "refresh" } }
  if (!bound.scope.letGo()) deps.refuse(bound.keys)
  return {}
}

async function settleSelfRoleRefusal(
  deps: MemberWriteDeps,
  member: Member,
  role: MemberRole,
  bound: Bound,
  kind: RefusalKind,
): Promise<MemberChangeResult> {
  const own = await checkOwnMembership(deps, bound)
  if (!own || bound.scope.letGo()) return {}
  if (own.role.id === role.id) {
    await settleOwnRole(deps, bound, null)
    return {
      notice: {
        kind: "roleChanged",
        name: member.displayName,
        role,
        self: true,
      },
    }
  }
  if (kind === "forbidden") deps.refuse(bound.keys)
  else refetch(deps, bound, bound.keys.list(), bound.keys.invitations())
  return { notice: { kind: "roleUnconfirmed" } }
}

async function settleNotFoundRefusal(
  deps: MemberWriteDeps,
  change: MemberChange,
  bound: Bound,
): Promise<MemberChangeResult> {
  // Another Admin's change may have ended the person's own membership (D20).
  if (!(await checkOwnMembership(deps, bound)) || bound.scope.letGo()) return {}
  refetch(deps, bound, bound.keys.list(), bound.keys.invitations())
  if (change.kind !== "revoke") await refetchAssignments(deps, bound)
  return {
    notice:
      change.kind === "revoke"
        ? { kind: "invitationGone", email: change.invitation.email }
        : { kind: "memberGone", name: change.member.displayName },
  }
}

/**
 * A change the API refused. A retry of the person's own change after it landed, or a
 * change refused because another Admin's came first, completes once the session shows
 * it (D8, D20); a refusal for permission forgets the Admin lists (D15); and another
 * member or invitation already gone says so and reads again. Any other failure keeps
 * its panel open to try again; a Dismiss, which has none, says so on the page.
 */
export async function settleRefused(
  deps: MemberWriteDeps,
  change: MemberChange,
  bound: Bound,
  kind: AppErrorKind,
): Promise<MemberChangeResult> {
  if (kind !== "forbidden" && kind !== "not-found") {
    if (change.kind === "revoke" && change.invitation.status === "expired")
      return { notice: { kind: "dismissFailed" } }
    return { problem: "failed" }
  }
  if (bound.self && change.kind === "remove")
    return settleSelfRemovalRefusal(deps, bound, kind)
  if (bound.self && change.kind === "access" && change.role)
    return settleSelfRoleRefusal(deps, change.member, change.role, bound, kind)
  if (kind === "forbidden") {
    if (!bound.scope.letGo()) deps.refuse(bound.keys)
    return {}
  }
  return settleNotFoundRefusal(deps, change, bound)
}
