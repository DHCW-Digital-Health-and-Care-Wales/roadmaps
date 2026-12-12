import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Invitation, MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { roleChangeWarnings } from "@/domain/members/member-changes"
import type { MembersRepository } from "@/domain/members/members-repository"
import { useApiAuth } from "@/features/auth/use-api-auth"
import { useAuth } from "@/features/auth/use-auth"
import { useHeldState } from "@/features/roadmaps/editing/held-state-context"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import {
  useWriteStart,
  type WriteStart,
} from "@/features/roadmaps/write-hold/write-hold-context"
import { isAppError } from "@/lib/errors"

import {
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
      readonly kind:
        | "revoked"
        | "dismissed"
        | "notPending"
        | "invitationGone"
        | "dismissFailed"
      readonly email: string
    }
  | {
      readonly kind: "roleChanged"
      readonly name: string
      readonly role: MemberRole
      readonly self: boolean
    }
  | { readonly kind: "removed" | "memberGone"; readonly name: string }
  | { readonly kind: "unconfirmed" | "refresh" }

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

/**
 * One tenant's member and invitation changes (STY-113 S3), one at a time. Each binds its
 * repository, keys, tenant and write start when it begins (D11), settles through the
 * adapter's replay, off the write hold, and refreshes what it changed (D15). A change to
 * the signed-in person's own access checks the session first, so the page follows what
 * they now hold before it reads again (D8, D14, D20).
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
  const personId = heldApiSessionOf(useAuth().state)?.personId
  const [notice, setNotice] = useState<{
    readonly tenantSlug: string
    readonly notice: MemberNotice
  } | null>(null)

  const { mutate, isPending, data, reset } = useMutation({
    mutationKey: ["members-write", tenantSlug],
    // An offline send must settle through the adapter, not lock the panel in a queue.
    networkMode: "always",
    mutationFn: async ({
      change,
      bound,
    }: {
      change: MemberChange
      bound: Bound
    }): Promise<MemberChangeResult> => {
      try {
        return await apply(change, bound)
      } catch (error) {
        if (!isAppError(error)) throw error
        return await refused(change, bound, error.kind)
      }
    },
    onSuccess: (result, { bound }) => {
      if (!bound.scope.letGo() && result.notice)
        setNotice({ tenantSlug: bound.tenantSlug, notice: result.notice })
    },
  })
  // Reset on unmount and whenever permission changes, so an old problem never returns.
  useEffect(() => reset, [reset, allowed])

  function refetch(bound: Bound, ...queryKeys: (readonly unknown[])[]) {
    if (bound.scope.letGo()) return
    for (const queryKey of queryKeys)
      void client.invalidateQueries({ queryKey })
  }

  /** A first read without data joins one in flight: cancel its pre-write answer first. */
  async function refetchInvitations(bound: Bound) {
    const invitations = { queryKey: bound.keys.invitations() }
    await client.cancelQueries(invitations)
    refetch(bound, invitations.queryKey)
  }

  /** The signed-in person's membership of the bound tenant, as the session now says. */
  function ownMembership(bound: Bound) {
    return heldApiSessionOf(auth.getSnapshot())?.memberships.find(
      (membership) => membership.tenantSlug === bound.tenantSlug,
    )
  }

  /**
   * After the person's own role changed: check the session before any read (D15), then
   * read their roadmaps again. Losing `members:manage` (`member` answered with no
   * management) forgets the Admin lists and redacts the directory even if the check
   * failed.
   */
  async function settleOwnRole(bound: Bound, member: Member | null) {
    await auth.refreshSession()
    if (bound.scope.letGo()) return
    void client.invalidateQueries({
      queryKey: roadmapKeysFor(bound.tenantSlug).list(),
    })
    const manages =
      member === null
        ? ownMembership(bound)?.permissions.includes("members:manage")
        : member.management !== null
    if (manages === false) refuse(bound.keys)
    else refetch(bound, bound.keys.list())
  }

  /**
   * After the person's own removal may have landed: checks the session, and whether the
   * tab is to leave the tenant, which then confirms it (D14) rather than reading again.
   */
  async function leftOnCheck(bound: Bound): Promise<boolean> {
    const callOff = heldState.leave(bound.tenantSlug, bound.organisation)
    await auth.refreshSession()
    if (!ownMembership(bound)) return true
    callOff()
    return false
  }

  async function apply(
    change: MemberChange,
    bound: Bound,
  ): Promise<MemberChangeResult> {
    const { repository, keys } = bound
    switch (change.kind) {
      case "revoke": {
        const { invitation } = change
        const { status } = await repository.revokeInvitation(invitation.id)
        await refetchInvitations(bound)
        if (status === "notPending") refetch(bound, keys.list())
        const kind =
          status === "revoked"
            ? invitation.status === "expired"
              ? "dismissed"
              : "revoked"
            : status
        return {
          notice:
            kind === "unconfirmed"
              ? { kind }
              : { kind, email: invitation.email },
        }
      }
      case "role": {
        const { member, role, from } = change
        const outcome = await repository.changeMemberRole(
          member.personId,
          role.id,
        )
        switch (outcome.status) {
          case "lastAdmin":
            refetch(bound, keys.list())
            return { problem: "lastAdmin" }
          case "roleMissing":
            refetch(bound, keys.roles())
            return { problem: "roleMissing" }
          case "unconfirmed":
            if (bound.self) await settleOwnRole(bound, null)
            refetch(bound, keys.list(), keys.invitations())
            return { notice: { kind: "unconfirmed" } }
          case "changed":
            if (bound.self) await settleOwnRole(bound, outcome.member)
            else {
              refetch(bound, keys.list())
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
        break
      }
      case "remove": {
        const { member } = change
        const { status } = await repository.removeMember(member.personId)
        if (status === "lastAdmin") {
          refetch(bound, keys.list())
          return { problem: "lastAdmin" }
        }
        if (bound.self && (await leftOnCheck(bound))) return {}
        refetch(bound, keys.list(), keys.invitations())
        return {
          notice:
            status === "unconfirmed"
              ? { kind: "unconfirmed" }
              : bound.self
                ? // The session check failed: the removal itself was answered.
                  { kind: "refresh" }
                : { kind: "removed", name: member.displayName },
        }
      }
    }
  }

  /**
   * A change the API refused for access: a retry of the person's own change after it
   * landed, or another Admin's change first, completes once the session shows it (D8,
   * D20); a refusal for permission forgets the Admin lists (D15); and another member or
   * invitation already gone says so and reads again. The session ending under a write
   * keeps its panel open to try again.
   */
  async function refused(
    change: MemberChange,
    bound: Bound,
    kind: string,
  ): Promise<MemberChangeResult> {
    const { keys } = bound
    if (kind === "unauthenticated") return { problem: "interrupted" }
    if (kind !== "forbidden" && kind !== "not-found") {
      if (change.kind === "revoke" && change.invitation.status === "expired")
        return {
          notice: { kind: "dismissFailed", email: change.invitation.email },
        }
      return { problem: "failed" }
    }
    if (bound.self && change.kind === "remove") {
      if (await leftOnCheck(bound)) return {}
      if (kind === "not-found") {
        refetch(bound, keys.list(), keys.invitations())
        return { notice: { kind: "refresh" } }
      }
    }
    if (bound.self && change.kind === "role") {
      await auth.refreshSession()
      const now = ownMembership(bound)
      if (now?.role.id === change.role.id) {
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
    }
    if (kind === "forbidden") {
      if (!bound.scope.letGo()) refuse(keys)
      return {}
    }
    refetch(bound, keys.list(), keys.invitations())
    return {
      notice:
        change.kind === "revoke"
          ? { kind: "invitationGone", email: change.invitation.email }
          : { kind: "memberGone", name: change.member.displayName },
    }
  }

  const shown = notice?.tenantSlug === tenantSlug ? notice.notice : null
  return {
    /** Starts `change`; `then` hears what it came to, while the page still shows. */
    submit: (
      change: MemberChange,
      then?: (result: MemberChangeResult) => void,
    ) => {
      if (!allowed || !repository) return
      setNotice(null)
      const self =
        change.kind !== "revoke" && change.member.personId === personId
      mutate(
        {
          change,
          bound: {
            tenantSlug,
            organisation: tenant.name,
            keys,
            repository,
            scope: start(),
            self,
          },
        },
        {
          onSuccess: (result) => {
            then?.(result)
          },
        },
      )
    },
    busy: isPending,
    problem: data?.problem,
    notice: shown,
    dismissNotice: () => {
      setNotice(null)
    },
    reset,
  }
}
