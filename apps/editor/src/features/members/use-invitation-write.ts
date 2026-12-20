import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import type {
  IssuedInvitation,
  NewInvitation,
} from "@/domain/members/invitation"
import { useApiAuth } from "@/features/auth/use-api-auth"
import { useAuth } from "@/features/auth/use-auth"
import { useWriteStart } from "@/features/roadmaps/write-hold/write-hold-context"
import { isAppError } from "@/lib/errors"

import {
  membersKeysFor,
  membersWriteKey,
  useManagementRefusal,
} from "./members-queries"
import { useMembersRepository } from "./members-repository-context"

type Request = { create: NewInvitation } | { reissue: string }

/**
 * One panel, one write at a time. Bind its repository, keys and stamp before sending.
 * Only the panel holds the issued link, never even the mutation's return value.
 */
export function useInvitationWrite(tenantSlug: string, allowed: boolean) {
  const client = useQueryClient()
  const keys = membersKeysFor(tenantSlug)
  const refuse = useManagementRefusal()
  const connected = useAuth().state.status === "connected"
  const repository = useMembersRepository(tenantSlug)
  const start = useWriteStart()
  const { refreshSession, refreshProviders } = useApiAuth()
  const [result, setResult] = useState<{
    tenantSlug: string
    issued: IssuedInvitation | null
  } | null>(null)
  if (result && (!allowed || result.tenantSlug !== tenantSlug)) setResult(null)
  const { mutate, isPending, data, error, reset } = useMutation({
    mutationKey: membersWriteKey(tenantSlug),
    gcTime: 0,
    // An offline send must settle through the adapter, not lock the dialog in a queue.
    networkMode: "always",
    mutationFn: async ({
      request,
      scope,
      target,
      repository,
    }: {
      request: Request
      target: NonNullable<typeof result>
      keys: typeof keys
      scope: ReturnType<typeof start>
      repository: ReturnType<typeof useMembersRepository>
    }) => {
      if (!repository) throw new Error("No members outside a tenant")
      const outcome =
        "create" in request
          ? await repository.createInvitation(request.create)
          : await repository.reissueInvitation(request.reissue)
      if (outcome.status === "issued" && !scope.letGo())
        setResult((current) =>
          current === target ? { ...target, issued: outcome } : current,
        )
      return outcome.status
    },
    onSettled: async (status, error, { keys, scope, request }) => {
      if (scope.letGo()) return
      if (isAppError(error) && error.kind === "forbidden") {
        refuse(keys)
        return
      }
      if (
        "create" in request &&
        isAppError(error) &&
        error.kind === "not-found"
      )
        void refreshSession()
      if (status === "providerDisabled") void refreshProviders()
      if (status === "roleMissing")
        void client.invalidateQueries({ queryKey: keys.roles() })
      if (
        status === "notPending" ||
        (isAppError(error) && error.kind === "not-found")
      )
        void client.invalidateQueries({ queryKey: keys.list() })
      // A first load without data joins an in-flight read even on invalidation.
      // Cancel that pre-write snapshot so it cannot hide a newly issued invitation.
      const invitations = { queryKey: keys.invitations() }
      await client.cancelQueries(invitations)
      if (!scope.letGo()) void client.invalidateQueries(invitations)
    },
  })
  // Reset on unmount and whenever permission changes, so an old refusal never returns.
  useEffect(() => reset, [reset, allowed])
  const failure = isAppError(error) ? error.kind : null
  return {
    submit: (request: Request) => {
      if (!allowed) return
      // A close or a loss of permission replaces this target. Even if access
      // returns, the previous request must never populate a new panel.
      const target = { tenantSlug, issued: null }
      setResult(target)
      mutate({ request, keys, target, repository, scope: start() })
    },
    busy: isPending,
    issued: result?.issued ?? null,
    problem: error
      ? failure === "not-found"
        ? ("gone" as const)
        : failure === "unauthenticated"
          ? connected
            ? ("interrupted" as const)
            : ("sessionExpired" as const)
          : ("failed" as const)
      : data === "issued"
        ? undefined
        : data,
    reset: () => {
      setResult(null)
      reset()
    },
  }
}

export type InvitationWrite = ReturnType<typeof useInvitationWrite>
