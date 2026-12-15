import { createMutation, useQueryClient } from "@tanstack/svelte-query"

import type {
  IssuedInvitation,
  NewInvitation,
} from "@/domain/members/invitation"
import type { MembersRepository } from "@/domain/members/members-repository"
import { useApiAuth } from "@/features/auth/use-api-auth.svelte.ts"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import {
  useWriteStart,
  type WriteStart,
} from "@/features/roadmaps/write-hold/write-hold-context.svelte.ts"
import { isAppError } from "@/lib/errors"

import {
  membersWriteKey,
  useManagementRefusal,
  useMembersKeys,
  type MembersKeys,
} from "./members-queries.svelte.ts"
import { useMembersRepository } from "./members-repository-context.svelte.ts"

type Request = { create: NewInvitation } | { reissue: string }

interface InvitationResult {
  readonly tenantSlug: string
  readonly issued: IssuedInvitation | null
}

/**
 * One panel, one write at a time. Bind its repository, keys and stamp before sending.
 * Only the panel holds the issued link, never even the mutation's return value.
 */
export function useInvitationWrite(
  tenantSlug: string | (() => string),
  allowed: boolean | (() => boolean),
) {
  const getSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug
  const getAllowed = typeof allowed === "function" ? allowed : () => allowed

  const client = useQueryClient()
  const keys = useMembersKeys(getSlug)
  const refuse = useManagementRefusal()
  const auth = useAuth()
  const repository = useMembersRepository(getSlug)
  const start = useWriteStart()
  const { refreshSession, refreshProviders } = useApiAuth()

  // `$state.raw` keeps exact reference identity for `result === target`.
  let result = $state.raw<InvitationResult | null>(null)

  $effect.pre(() => {
    const currentAllowed = getAllowed()
    const currentSlug = getSlug()
    if (result && (!currentAllowed || result.tenantSlug !== currentSlug)) {
      result = null
    }
  })

  const mutation = createMutation(() => ({
    mutationKey: membersWriteKey(getSlug()),
    gcTime: 0,
    // An offline send must settle through the adapter, not lock the dialog in a queue.
    networkMode: "always" as const,
    mutationFn: async ({
      request,
      scope,
      target,
      repository: boundRepository,
    }: {
      request: Request
      target: InvitationResult
      keys: MembersKeys
      scope: WriteStart
      repository: MembersRepository | null
    }) => {
      if (!boundRepository) throw new Error("No members outside a tenant")
      const outcome =
        "create" in request
          ? await boundRepository.createInvitation(request.create)
          : await boundRepository.reissueInvitation(request.reissue)
      if (outcome.status === "issued" && !scope.letGo() && result === target) {
        result = { ...target, issued: outcome }
      }
      return outcome.status
    },
    onSettled: async (status, error, { keys: boundKeys, scope, request }) => {
      if (scope.letGo()) return
      if (isAppError(error) && error.kind === "forbidden") {
        refuse(boundKeys)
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
        void client.invalidateQueries({ queryKey: boundKeys.roles() })
      if (
        status === "notPending" ||
        (isAppError(error) && error.kind === "not-found")
      )
        void client.invalidateQueries({ queryKey: boundKeys.list() })
      // A first load without data joins an in-flight read even on invalidation.
      // Cancel that pre-write snapshot so it cannot hide a newly issued invitation.
      const invitations = { queryKey: boundKeys.invitations() }
      await client.cancelQueries(invitations)
      if (!scope.letGo()) void client.invalidateQueries(invitations)
    },
  }))

  // Reset on unmount and whenever permission changes, so an old refusal never returns.
  $effect(() => {
    void getAllowed()
    return () => {
      mutation.reset()
    }
  })

  return {
    submit: (request: Request) => {
      if (!getAllowed()) return
      const slug = getSlug()
      // A close or a loss of permission replaces this target. Even if access
      // returns, the previous request must never populate a new panel.
      const target: InvitationResult = { tenantSlug: slug, issued: null }
      result = target
      mutation.mutate({
        request,
        keys: keys.current,
        target,
        repository: repository.current,
        scope: start(),
      })
    },
    get busy() {
      return mutation.isPending
    },
    get issued() {
      return getAllowed() && result?.tenantSlug === getSlug()
        ? result.issued
        : null
    },
    get problem() {
      const error = mutation.error
      if (error) {
        const failure = isAppError(error) ? error.kind : null
        return failure === "not-found"
          ? ("gone" as const)
          : failure === "unauthenticated"
            ? auth.state.status === "connected"
              ? ("interrupted" as const)
              : ("sessionExpired" as const)
            : ("failed" as const)
      }
      return mutation.data === "issued" ? undefined : mutation.data
    },
    reset: () => {
      result = null
      mutation.reset()
    },
  }
}

export type InvitationWrite = ReturnType<typeof useInvitationWrite>
