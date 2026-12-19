import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAssignmentsRepository } from "@/features/assignments/assignments-repository-context"
import { useApiAuth } from "@/features/auth/use-api-auth"
import { useAuth } from "@/features/auth/use-auth"
import { useHeldState } from "@/features/roadmaps/editing/held-state-context"
import { useWriteStart } from "@/features/roadmaps/write-hold/write-hold-context"
import { isAppError, isUnauthenticated } from "@/lib/errors"

import { sendMemberChange, settleRefused } from "./member-write-settlement"
import type {
  Bound,
  MemberChange,
  MemberChangeResult,
  MemberNotice,
  MemberProblem,
  MemberWriteDeps,
} from "./member-write-types"
import {
  membersKeysFor,
  membersWriteKey,
  useManagementRefusal,
} from "./members-queries"
import { useMembersRepository } from "./members-repository-context"

export type {
  MemberChange,
  MemberChangeResult,
  MemberNotice,
  MemberProblem,
} from "./member-write-types"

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

function writeProblem(
  data: MemberChangeResult | undefined,
  error: Error | null,
): MemberProblem | undefined {
  if (data?.problem) return data.problem
  if (!error) return undefined
  return isUnauthenticated(error) ? "interrupted" : "failed"
}

/**
 * One tenant's member and invitation changes (STY-113 S3), one at a time. Each binds its
 * repositories, keys, tenant and write start when it begins (D11), settles through the
 * adapters' replay, off the write hold, and refreshes what it changed (D15): a role
 * change or a removal the tenant's assignments too, which it may end (STY-169 D11). A
 * save of `Manage member` changes the role first, then writes each assignment in turn,
 * stopping at the first that doesn't land and checking the write's start before each
 * (STY-169 D7). A
 * change to the signed-in person's own access checks the session first, so the page
 * follows what they now hold before it reads again (D8, D14, D20). A notice naming an
 * invitee shows only while the person may still manage members and is connected.
 */
export function useMemberWrite(tenant: TenantMembership, allowed: boolean) {
  const { tenantSlug } = tenant
  const client = useQueryClient()
  const keys = membersKeysFor(tenantSlug)
  const refuse = useManagementRefusal()
  const repository = useMembersRepository(tenantSlug)
  const assignmentsRepository = useAssignmentsRepository(tenantSlug)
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
  const deps: MemberWriteDeps = { client, refuse, auth, heldState }

  const { mutate, isPending, data, error, reset } = useMutation({
    mutationKey: membersWriteKey(tenantSlug),
    // An offline send must settle through the adapter, not lock the panel in a queue.
    networkMode: "always",
    // The change names members and invitees: keep none of it once the page lets go.
    gcTime: 0,
    mutationFn: async ({ change, bound }: Variables) => {
      let handle: () => Promise<MemberChangeResult>
      try {
        handle = await sendMemberChange(deps, change, bound)
      } catch (error) {
        // A 401 reaches the query client, which ends the session it was sent in.
        if (!isAppError(error) || error.kind === "unauthenticated") throw error
        // Hoisted out of the closure: React Compiler bails out on capturing a catch binding.
        const { kind } = error
        handle = () => settleRefused(deps, change, bound, kind)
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
          assignments: assignmentsRepository,
          scope: start(),
          self,
        },
        onResult,
      })
    },
    busy: isPending,
    problem: writeProblem(data, error),
    notice: shown,
    dismissNotice: () => {
      setNotice(null)
    },
    reset,
  }
}
