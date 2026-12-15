import { createMutation, useQueryClient } from "@tanstack/svelte-query"

import {
  withLeadWrites,
  type RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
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
import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"
import { useAssignmentsRepository } from "@/features/assignments/assignments-repository-context.svelte.ts"
import { useApiAuth } from "@/features/auth/use-api-auth.svelte.ts"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import { useHeldState } from "@/features/roadmaps/editing/held-state-context.svelte.ts"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import {
  useWriteStart,
  type WriteStart,
} from "@/features/roadmaps/write-hold/write-hold-context.svelte.ts"
import { isAppError, isUnauthenticated, type AppErrorKind } from "@/lib/errors"

import {
  writeAssignments,
  type AssignmentsProblem,
  type AssignmentsWritten,
} from "./assignment-writes"
import {
  membersWriteKey,
  useManagementRefusal,
  useMembersKeys,
  type MembersKeys,
} from "./members-queries.svelte.ts"
import { useMembersRepository } from "./members-repository-context.svelte.ts"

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
interface Bound {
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

interface Variables {
  readonly change: MemberChange
  readonly bound: Bound
  /**
   * Hears what a change the write settled came to, unless the write was let go: even
   * after this hook reset or unmounted, so a change still settles when it took the
   * person's permission. A role change or removal that rejects shows as `problem`.
   */
  readonly onResult: ((result: MemberChangeResult) => void) | undefined
}

/** A save's role change that landed, and the member as it answered. */
interface ChangedRole {
  readonly change: RoleChange
  readonly member: Member
}

/**
 * One tenant's member and invitation changes (STY-113 S3), one at a time. Each binds its
 * repositories, keys, tenant and write start when it begins (D11), settles through the
 * adapters' replay, off the write hold, and refreshes what it changed (D15): a role
 * change or a removal the tenant's assignments too, which it may end (STY-169 D11). A
 * save of `Manage member` changes the role first, then writes each assignment in turn,
 * stopping at the first that doesn't land and checking the write's start before each
 * (STY-169 D7). A change to the signed-in person's own access checks the session first,
 * so the page follows what they now hold before it reads again (D8, D14, D20). A notice
 * naming an invitee shows only while the person may still manage members and is connected.
 */
export function useMemberWrite(
  tenant: TenantMembership | (() => TenantMembership),
  allowed: boolean | (() => boolean),
) {
  const getTenant = typeof tenant === "function" ? tenant : () => tenant
  const getAllowed = typeof allowed === "function" ? allowed : () => allowed
  const getSlug = () => getTenant().tenantSlug

  const client = useQueryClient()
  const keys = useMembersKeys(getSlug)
  const refuse = useManagementRefusal()
  const repository = useMembersRepository(getSlug)
  const assignmentsRepository = useAssignmentsRepository(getSlug)
  const start = useWriteStart()
  const apiAuth = useApiAuth()
  const heldState = useHeldState()
  const auth = useAuth()

  // `$state.raw` preserves exact reference identity of `notice.notice` across reconnects.
  let notice = $state.raw<{
    readonly tenantSlug: string
    readonly notice: MemberNotice
  } | null>(null)

  /** Reads `queryKeys` again, unless a check since the answer let the tenant go. */
  function refetch(bound: Bound, ...queryKeys: (readonly unknown[])[]) {
    if (bound.scope.letGo()) return
    for (const queryKey of queryKeys)
      void client.invalidateQueries({ queryKey })
  }

  /**
   * Reads `queryKey` again after a write. A first read without data joins one in flight,
   * so cancel its pre-write answer first.
   */
  async function refetchAfterWrite(bound: Bound, queryKey: readonly unknown[]) {
    if (bound.scope.letGo()) return
    await client.cancelQueries({ queryKey })
    refetch(bound, queryKey)
  }

  const refetchInvitations = (bound: Bound) =>
    refetchAfterWrite(bound, bound.keys.invitations())

  /** The bound tenant's assignments, which a role change or removal may end. */
  const refetchAssignments = (bound: Bound) =>
    refetchAfterWrite(bound, assignmentKeysFor(bound.tenantSlug))

  /**
   * Reads `queryKeys` again, a read under way included, and waits for those shown, so
   * what the open panel shows next is what the API holds after the write.
   */
  async function readAgainNow(
    bound: Bound,
    ...queryKeys: (readonly unknown[])[]
  ) {
    if (bound.scope.letGo()) return
    await Promise.all(
      queryKeys.map((queryKey) => client.invalidateQueries({ queryKey })),
    )
  }

  /**
   * A save's role change no answer confirmed, which held back its assignment writes
   * (STY-169 D7): the member and assignments read again, waited for, so the panel shows
   * the role the member now has, and keeps the roadmaps chosen to try again.
   */
  async function roleUnconfirmed(bound: Bound): Promise<MemberChangeResult> {
    await readAgainNow(
      bound,
      bound.keys.list(),
      assignmentKeysFor(bound.tenantSlug),
    )
    refetch(bound, bound.keys.invitations())
    return { problem: "unconfirmed" }
  }

  /** Checks the session; then the person's membership of the bound tenant, if any. */
  async function checkOwnMembership(bound: Bound) {
    await apiAuth.refreshSession()
    return heldApiSessionOf(apiAuth.getSnapshot())?.memberships.find(
      (membership) => membership.tenantSlug === bound.tenantSlug,
    )
  }

  /**
   * After the person's own role changed: check the session before any read (D15), then
   * read their roadmaps and the assignments again. Losing `members:manage` (`member`
   * answered with no management) forgets the Admin lists and redacts the directory even
   * if the check failed.
   */
  async function settleOwnRole(bound: Bound, member: Member | null) {
    const own = await checkOwnMembership(bound)
    if (bound.scope.letGo()) return
    void client.invalidateQueries({
      queryKey: roadmapKeysFor(bound.tenantSlug).list(),
    })
    await refetchAssignments(bound)
    const manages =
      member === null
        ? own?.permissions.includes("members:manage")
        : member.management !== null
    if (manages === false) refuse(bound.keys)
    else refetch(bound, bound.keys.list())
  }

  /**
   * After the person's own removal may have landed: notes the leave, checks the session,
   * and says whether the tab is to leave the tenant, which then confirms it (D14). One
   * the API `answered` stays noted when the check fails or is overtaken, so whichever
   * check drops the tenant confirms the leave; the Admin lists go meanwhile (D15).
   */
  async function leftOnCheck(
    bound: Bound,
    answered: boolean,
  ): Promise<boolean> {
    const callOff = heldState.noteLeaving(bound.tenantSlug, bound.organisation)
    if (!(await checkOwnMembership(bound))) return true
    if (!answered) callOff()
    else if (!bound.scope.letGo()) refuse(bound.keys)
    return false
  }

  /**
   * Holds a role change's answer in the members read so far, as it lands, so a read
   * after it that fails leaves the panel on the role the API gave, never taken for
   * another Admin's change, while a read that answers later still stands (D7).
   */
  function holdRole(bound: Bound, member: Member) {
    if (bound.scope.letGo()) return
    client.setQueryData<Member[]>(bound.keys.list(), (read) =>
      read?.map((each) =>
        each.personId === member.personId
          ? { ...each, role: member.role }
          : each,
      ),
    )
  }

  /**
   * Holds an assignment write's answer in the assignments read so far, as it lands, so a
   * read after it that fails leaves Save changes retrying only what is left (D7).
   */
  function holdWrite(
    bound: Bound,
    member: Member,
    write: "assign" | "unassign",
    roadmap: Roadmap,
  ) {
    if (bound.scope.letGo()) return
    client.setQueryData<RoadmapAssignments>(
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
  async function stillListed(member: Member, bound: Bound) {
    try {
      const members = await client.query({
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

  async function revoked(
    invitation: Invitation,
    status: RevokeOutcome["status"],
    bound: Bound,
  ): Promise<MemberChangeResult> {
    await refetchInvitations(bound)
    if (status === "notPending") refetch(bound, bound.keys.list())
    if (status === "unconfirmed") return { notice: { kind: status } }
    const kind =
      status === "notPending"
        ? status
        : invitation.status === "expired"
          ? "dismissed"
          : "revoked"
    return { notice: { kind, email: invitation.email } }
  }

  async function roleChanged(
    { member, role, from }: RoleChange,
    outcome: RoleChangeOutcome,
    bound: Bound,
  ): Promise<MemberChangeResult> {
    const { keys: boundKeys } = bound
    switch (outcome.status) {
      case "lastAdmin":
        refetch(bound, boundKeys.list())
        return { problem: "lastAdmin" }
      case "roleMissing":
        refetch(bound, boundKeys.roles())
        return { problem: "roleMissing" }
      case "unconfirmed":
        if (bound.self) await settleOwnRole(bound, null)
        else await refetchAssignments(bound)
        refetch(bound, boundKeys.list(), boundKeys.invitations())
        return { notice: { kind: "unconfirmed" } }
      case "changed":
        if (bound.self) await settleOwnRole(bound, outcome.member)
        else {
          refetch(bound, boundKeys.list())
          await refetchAssignments(bound)
          if (
            from &&
            roleChangeWarnings(from.permissions, role.permissions)
              .revokesInvitations
          )
            await refetchInvitations(bound)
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
  async function assignmentsWritten(
    change: Extract<MemberChange, { kind: "access" }>,
    changed: ChangedRole | null,
    { saved, failed }: AssignmentsWritten,
    bound: Bound,
  ): Promise<MemberChangeResult> {
    const { member } = change
    if (changed)
      await roleChanged(
        changed.change,
        { status: "changed", member: changed.member },
        bound,
      )
    if (!failed) {
      if (!changed) await refetchAssignments(bound)
      refetch(bound, roadmapKeysFor(bound.tenantSlug).list())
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
      bound,
      bound.keys.list(),
      assignmentKeysFor(bound.tenantSlug),
      roadmapKeysFor(bound.tenantSlug).list(),
    )
    if (failed.why === "forbidden" || failed.why === "notFound") {
      if (!(await checkOwnMembership(bound)) || bound.scope.letGo()) return {}
      if (failed.why === "notFound" && !(await stillListed(member, bound)))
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

  async function removed(
    member: Member,
    status: RemovalOutcome["status"],
    bound: Bound,
  ): Promise<MemberChangeResult> {
    const { keys: boundKeys } = bound
    if (status === "lastAdmin") {
      refetch(bound, boundKeys.list())
      return { problem: "lastAdmin" }
    }
    if (bound.self) {
      if (await leftOnCheck(bound, status === "removed")) return {}
      if (status === "removed") return { notice: { kind: "refresh" } }
    }
    refetch(bound, boundKeys.list(), boundKeys.invitations())
    await refetchAssignments(bound)
    return {
      notice:
        status === "unconfirmed"
          ? { kind: "unconfirmed" }
          : { kind: "removed", name: member.displayName },
    }
  }

  /** Sends `change`, returning how to handle its answer. */
  async function send(
    change: MemberChange,
    bound: Bound,
  ): Promise<() => Promise<MemberChangeResult>> {
    const { repository: boundRepository } = bound
    switch (change.kind) {
      case "revoke": {
        const outcome = await boundRepository.revokeInvitation(
          change.invitation.id,
        )
        return () => revoked(change.invitation, outcome.status, bound)
      }
      case "access": {
        const { member, role, from, assign, unassign } = change
        let changed: ChangedRole | null = null
        if (role) {
          const outcome = await boundRepository.changeMemberRole(
            member.personId,
            role.id,
          )
          const roleChange = { member, role, from }
          const writes = assign.length + unassign.length > 0
          // No answer confirmed the role: keep the panel, and its roadmaps, to try again.
          if (outcome.status === "unconfirmed" && writes && !bound.self)
            return () => roleUnconfirmed(bound)
          // A role that may not edit roadmaps ends them with it (STY-111 D3): no writes.
          if (
            outcome.status !== "changed" ||
            !role.permissions.includes("roadmaps:edit") ||
            !writes
          )
            return () => roleChanged(roleChange, outcome, bound)
          changed = { change: roleChange, member: outcome.member }
          holdRole(bound, outcome.member)
        }
        const written = await writeAssignments({
          repository: bound.assignments,
          member,
          assign,
          unassign,
          letGo: bound.scope.letGo,
          onSaved: (write, roadmap) => {
            holdWrite(bound, member, write, roadmap)
          },
          onUnauthenticated: () => {
            refetch(
              bound,
              bound.keys.list(),
              assignmentKeysFor(bound.tenantSlug),
              roadmapKeysFor(bound.tenantSlug).list(),
            )
          },
        })
        return () => assignmentsWritten(change, changed, written, bound)
      }
      case "remove": {
        const outcome = await boundRepository.removeMember(
          change.member.personId,
        )
        return () => removed(change.member, outcome.status, bound)
      }
    }
  }

  /**
   * A change the API refused. A retry of the person's own change after it landed, or a
   * change refused because another Admin's came first, completes once the session shows
   * it (D8, D20); a refusal for permission forgets the Admin lists (D15); and another
   * member or invitation already gone says so and reads again. Any other failure keeps
   * its panel open to try again; a Dismiss, which has none, says so on the page.
   */
  async function refused(
    change: MemberChange,
    bound: Bound,
    kind: AppErrorKind,
  ): Promise<MemberChangeResult> {
    const { keys: boundKeys } = bound
    if (kind !== "forbidden" && kind !== "not-found") {
      if (change.kind === "revoke" && change.invitation.status === "expired")
        return { notice: { kind: "dismissFailed" } }
      return { problem: "failed" }
    }
    if (bound.self && change.kind === "remove") {
      if (await leftOnCheck(bound, kind === "not-found")) return {}
      if (kind === "not-found") return { notice: { kind: "refresh" } }
    } else if (bound.self && change.kind === "access" && change.role) {
      const own = await checkOwnMembership(bound)
      if (!own || bound.scope.letGo()) return {}
      if (own.role.id === change.role.id) {
        await settleOwnRole(bound, null)
        return {
          notice: {
            kind: "roleChanged",
            name: change.member.displayName,
            role: change.role,
            self: true,
          },
        }
      }
      if (kind === "forbidden") refuse(boundKeys)
      else refetch(bound, boundKeys.list(), boundKeys.invitations())
      return { notice: { kind: "roleUnconfirmed" } }
    }
    if (kind === "forbidden") {
      if (!bound.scope.letGo()) refuse(boundKeys)
      return {}
    }
    // Another Admin's change may have ended the person's own membership (D20).
    if (!(await checkOwnMembership(bound)) || bound.scope.letGo()) return {}
    refetch(bound, boundKeys.list(), boundKeys.invitations())
    if (change.kind !== "revoke") await refetchAssignments(bound)
    return {
      notice:
        change.kind === "revoke"
          ? { kind: "invitationGone", email: change.invitation.email }
          : { kind: "memberGone", name: change.member.displayName },
    }
  }

  const mutation = createMutation(() => ({
    mutationKey: membersWriteKey(getSlug()),
    // An offline send must settle through the adapter, not lock the panel in a queue.
    networkMode: "always" as const,
    // The change names members and invitees: keep none of it once the page lets go.
    gcTime: 0,
    mutationFn: async ({ change, bound }: Variables) => {
      let handle: () => Promise<MemberChangeResult>
      try {
        handle = await send(change, bound)
      } catch (error) {
        // A 401 reaches the query client, which ends the session it was sent in.
        if (!isAppError(error) || error.kind === "unauthenticated") throw error
        handle = () => refused(change, bound, error.kind)
      }
      // A write let go (a sign-out, another person, the tenant gone) handles nothing.
      return bound.scope.letGo() ? {} : await handle()
    },
    // On the mutation, not the call: a change still settles when losing permission
    // mid-write resets this hook, so its notice can still take focus.
    onSuccess: (result, { bound, onResult }) => {
      if (bound.scope.letGo()) return
      if (result.notice) {
        notice = { tenantSlug: bound.tenantSlug, notice: result.notice }
      }
      onResult?.(result)
    },
    // The session ended under the write. A panel shows `interrupted` itself; a revoke's
    // question closes as the session expires, so the page says it instead.
    onError: (error, { change, bound, onResult }) => {
      if (bound.scope.letGo() || change.kind !== "revoke") return
      if (!isUnauthenticated(error)) return
      const interrupted: MemberNotice = { kind: "interrupted" }
      notice = { tenantSlug: bound.tenantSlug, notice: interrupted }
      onResult?.({ notice: interrupted })
    },
  }))

  // Reset on unmount and whenever permission changes, so an old problem never returns.
  $effect(() => {
    void getAllowed()
    return () => {
      mutation.reset()
    }
  })

  return {
    /** Starts `change`; `onResult` hears what it came to (see `Variables`). */
    submit: (
      change: MemberChange,
      onResult?: (result: MemberChangeResult) => void,
    ) => {
      const currentRepo = repository.current
      if (!getAllowed() || !currentRepo) return
      const currentTenant = getTenant()
      const personId = heldApiSessionOf(auth.state)?.personId
      notice = null
      const self =
        change.kind !== "revoke" && change.member.personId === personId
      mutation.mutate({
        change,
        bound: {
          tenantSlug: currentTenant.tenantSlug,
          organisation: currentTenant.name,
          keys: keys.current,
          repository: currentRepo,
          assignments: assignmentsRepository.current,
          scope: start(),
          self,
        },
        onResult,
      })
    },
    get busy() {
      return mutation.isPending
    },
    get problem(): MemberProblem | undefined {
      return (
        mutation.data?.problem ??
        (mutation.error
          ? isUnauthenticated(mutation.error)
            ? "interrupted"
            : "failed"
          : undefined)
      )
    },
    get notice(): MemberNotice | null {
      const slug = getSlug()
      const connected = auth.state.status === "connected"
      return notice?.tenantSlug === slug &&
        (!("email" in notice.notice) || (getAllowed() && connected))
        ? notice.notice
        : null
    },
    dismissNotice: () => {
      notice = null
    },
    reset: () => {
      mutation.reset()
    },
  }
}
