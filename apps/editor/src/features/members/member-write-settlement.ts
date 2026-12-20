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
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import type { AppErrorKind } from "@/lib/errors"

import { writeAssignments, type AssignmentsWritten } from "./assignment-writes"
import {
  holdRole,
  holdWrite,
  readAgainNow,
  refetch,
  refetchAssignments,
  refetchInvitations,
  stillListed,
} from "./member-write-cache"
import {
  checkOwnMembership,
  leftOnCheck,
  settleOwnRole,
} from "./member-write-session"
import type {
  Bound,
  ChangedRole,
  MemberChange,
  MemberChangeResult,
  MemberWriteDeps,
  RoleChange,
} from "./member-write-types"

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
 * the session first, and a member no longer listed closes the panel.
 */
async function settleAssignmentsWritten(
  deps: MemberWriteDeps,
  change: Extract<MemberChange, { kind: "access" }>,
  changed: ChangedRole | null,
  { saved, failed }: AssignmentsWritten,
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
  if (failed.why === "forbidden" || failed.why === "notFound") {
    if (!(await checkOwnMembership(deps, bound)) || bound.scope.letGo())
      return {}
    if (failed.why === "notFound" && !(await stillListed(deps, bound, member)))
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

function settleNonRefusalFailure(change: MemberChange): MemberChangeResult {
  if (change.kind === "revoke" && change.invitation.status === "expired")
    return { notice: { kind: "dismissFailed" } }
  return { problem: "failed" }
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
  if (kind !== "forbidden" && kind !== "not-found")
    return settleNonRefusalFailure(change)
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
