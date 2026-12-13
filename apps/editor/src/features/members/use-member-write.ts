import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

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
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { useApiAuth } from "@/features/auth/use-api-auth"
import { useAuth } from "@/features/auth/use-auth"
import { useHeldState } from "@/features/roadmaps/editing/held-state-context"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import {
  useWriteStart,
  type WriteStart,
} from "@/features/roadmaps/write-hold/write-hold-context"
import { isAppError, isUnauthenticated, type AppErrorKind } from "@/lib/errors"

import {
  membersWriteKey,
  useManagementRefusal,
  useMembersKeys,
  type MembersKeys,
} from "./members-queries"
import { useMembersRepository } from "./members-repository-context"

/**
 * A change to one member or invitation: revoking an invitation (dismissing it once
 * expired), changing a member's role from `from` (its permissions, when the roles read
 * has them), or removing a member.
 */
export type MemberChange =
  | { readonly kind: "revoke"; readonly invitation: Invitation }
  | {
      readonly kind: "role"
      readonly member: Member
      readonly role: MemberRole
      readonly from: MemberRole | undefined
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
 * it, or the chosen role has gone. `lastAdmin` replaces it with the 1C2 question.
 */
export type MemberProblem =
  "failed" | "interrupted" | "roleMissing" | "lastAdmin"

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

/**
 * One tenant's member and invitation changes (STY-113 S3), one at a time. Each binds its
 * repository, keys, tenant and write start when it begins (D11), settles through the
 * adapter's replay, off the write hold, and refreshes what it changed (D15): a role
 * change or a removal the tenant's assignments too, which it may end (STY-169 D11). A
 * change to the signed-in person's own access checks the session first, so the page
 * follows what they now hold before it reads again (D8, D14, D20). A notice naming an
 * invitee shows only while the person may still manage members and is connected.
 */
export function useMemberWrite(tenant: TenantMembership, allowed: boolean) {
  const { tenantSlug } = tenant
  const client = useQueryClient()
  const keys = useMembersKeys(tenantSlug)
  const refuse = useManagementRefusal()
  const repository = useMembersRepository(tenantSlug)
  const start = useWriteStart()
  const auth = useApiAuth()
  const heldState = useHeldState()
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId
  const connected = state.status === "connected"
  const [notice, setNotice] = useState<{
    readonly tenantSlug: string
    readonly notice: MemberNotice
  } | null>(null)

  const { mutate, isPending, data, error, reset } = useMutation({
    mutationKey: membersWriteKey(tenantSlug),
    // An offline send must settle through the adapter, not lock the panel in a queue.
    networkMode: "always",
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
      if (result.notice)
        setNotice({ tenantSlug: bound.tenantSlug, notice: result.notice })
      onResult?.(result)
    },
    // The session ended under the write. A panel shows `interrupted` itself; a revoke's
    // question closes as the session expires, so the page says it instead.
    onError: (error, { change, bound, onResult }) => {
      if (bound.scope.letGo() || change.kind !== "revoke") return
      if (!isUnauthenticated(error)) return
      const notice: MemberNotice = { kind: "interrupted" }
      setNotice({ tenantSlug: bound.tenantSlug, notice })
      onResult?.({ notice })
    },
  })
  // Reset on unmount and whenever permission changes, so an old problem never returns.
  useEffect(() => reset, [reset, allowed])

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

  /** Checks the session; then the person's membership of the bound tenant, if any. */
  async function checkOwnMembership(bound: Bound) {
    await auth.refreshSession()
    return heldApiSessionOf(auth.getSnapshot())?.memberships.find(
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

  /** Sends `change`, returning how to handle its answer. */
  async function send(
    change: MemberChange,
    bound: Bound,
  ): Promise<() => Promise<MemberChangeResult>> {
    const { repository } = bound
    switch (change.kind) {
      case "revoke": {
        const outcome = await repository.revokeInvitation(change.invitation.id)
        return () => revoked(change.invitation, outcome.status, bound)
      }
      case "role": {
        const outcome = await repository.changeMemberRole(
          change.member.personId,
          change.role.id,
        )
        return () => roleChanged(change, outcome, bound)
      }
      case "remove": {
        const outcome = await repository.removeMember(change.member.personId)
        return () => removed(change.member, outcome.status, bound)
      }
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
    { member, role, from }: Extract<MemberChange, { kind: "role" }>,
    outcome: RoleChangeOutcome,
    bound: Bound,
  ): Promise<MemberChangeResult> {
    const { keys } = bound
    switch (outcome.status) {
      case "lastAdmin":
        refetch(bound, keys.list())
        return { problem: "lastAdmin" }
      case "roleMissing":
        refetch(bound, keys.roles())
        return { problem: "roleMissing" }
      case "unconfirmed":
        if (bound.self) await settleOwnRole(bound, null)
        else await refetchAssignments(bound)
        refetch(bound, keys.list(), keys.invitations())
        return { notice: { kind: "unconfirmed" } }
      case "changed":
        if (bound.self) await settleOwnRole(bound, outcome.member)
        else {
          refetch(bound, keys.list())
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

  async function removed(
    member: Member,
    status: RemovalOutcome["status"],
    bound: Bound,
  ): Promise<MemberChangeResult> {
    const { keys } = bound
    if (status === "lastAdmin") {
      refetch(bound, keys.list())
      return { problem: "lastAdmin" }
    }
    if (bound.self) {
      if (await leftOnCheck(bound, status === "removed")) return {}
      if (status === "removed") return { notice: { kind: "refresh" } }
    }
    refetch(bound, keys.list(), keys.invitations())
    await refetchAssignments(bound)
    return {
      notice:
        status === "unconfirmed"
          ? { kind: "unconfirmed" }
          : { kind: "removed", name: member.displayName },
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
    const { keys } = bound
    if (kind !== "forbidden" && kind !== "not-found") {
      if (change.kind === "revoke" && change.invitation.status === "expired")
        return { notice: { kind: "dismissFailed" } }
      return { problem: "failed" }
    }
    if (bound.self && change.kind === "remove") {
      if (await leftOnCheck(bound, kind === "not-found")) return {}
      if (kind === "not-found") return { notice: { kind: "refresh" } }
    } else if (bound.self && change.kind === "role") {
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
      if (kind === "forbidden") refuse(keys)
      else refetch(bound, keys.list(), keys.invitations())
      return { notice: { kind: "roleUnconfirmed" } }
    }
    if (kind === "forbidden") {
      if (!bound.scope.letGo()) refuse(keys)
      return {}
    }
    // Another Admin's change may have ended the person's own membership (D20).
    if (!(await checkOwnMembership(bound)) || bound.scope.letGo()) return {}
    refetch(bound, keys.list(), keys.invitations())
    if (change.kind !== "revoke") await refetchAssignments(bound)
    return {
      notice:
        change.kind === "revoke"
          ? { kind: "invitationGone", email: change.invitation.email }
          : { kind: "memberGone", name: change.member.displayName },
    }
  }

  const shown =
    notice?.tenantSlug === tenantSlug &&
    (!("email" in notice.notice) || (allowed && connected))
      ? notice.notice
      : null
  return {
    /** Starts `change`; `onResult` hears what it came to (see `Variables`). */
    submit: (
      change: MemberChange,
      onResult?: (result: MemberChangeResult) => void,
    ) => {
      if (!allowed || !repository) return
      setNotice(null)
      const self =
        change.kind !== "revoke" && change.member.personId === personId
      mutate({
        change,
        bound: {
          tenantSlug,
          organisation: tenant.name,
          keys,
          repository,
          scope: start(),
          self,
        },
        onResult,
      })
    },
    busy: isPending,
    problem:
      data?.problem ??
      (error
        ? isUnauthenticated(error)
          ? "interrupted"
          : "failed"
        : undefined),
    notice: shown,
    dismissNotice: () => {
      setNotice(null)
    },
    reset,
  }
}
