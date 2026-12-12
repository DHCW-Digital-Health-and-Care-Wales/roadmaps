import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import type {
  IssuedInvitation,
  NewInvitation,
} from "@/domain/members/invitation"
import { useApiAuth } from "@/features/auth/use-api-auth"
import { useWriteStart } from "@/features/roadmaps/write-hold/write-hold-context"
import { isAppError } from "@/lib/errors"

import { forgetManagement, useMembersKeys } from "./members-queries"
import { useMembersRepository } from "./members-repository-context"

type Request = { create: NewInvitation } | { reissue: string }

/**
 * One panel, one write at a time. Bind its repository, keys and stamp before sending.
 * Only the panel holds the issued link, never even the mutation's return value.
 */
export function useInvitationWrite(tenantSlug: string) {
  const client = useQueryClient()
  const keys = useMembersKeys(tenantSlug)
  const repository = useMembersRepository(tenantSlug)
  const start = useWriteStart()
  const { refreshSession, refreshProviders } = useApiAuth()
  const [panel, setPanel] = useState<{
    keys: typeof keys
    issued: IssuedInvitation | null
  }>({ keys, issued: null })
  if (panel.keys !== keys) setPanel({ keys, issued: null })
  const { mutate, isPending, data, error, reset } = useMutation({
    mutationKey: ["members-write", tenantSlug],
    gcTime: 0,
    mutationFn: async ({
      request,
      scope,
      keys: bound,
      repository,
    }: {
      request: Request
      keys: typeof keys
      scope: ReturnType<typeof start>
      repository: ReturnType<typeof useMembersRepository>
    }) => {
      if (!repository) throw new Error("No members outside a tenant")
      const result =
        "create" in request
          ? await repository.createInvitation(request.create)
          : await repository.reissueInvitation(request.reissue)
      if (result.status === "issued" && !scope.letGo())
        setPanel((current) =>
          current.keys === bound ? { keys: bound, issued: result } : current,
        )
      return result.status
    },
    onSettled: async (status, error, { keys, scope }) => {
      if (scope.letGo()) return
      if (isAppError(error) && error.kind === "forbidden") {
        forgetManagement(client, keys)
        void refreshSession()
        return
      }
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
  useEffect(() => reset, [reset])
  const failure = isAppError(error) ? error.kind : null
  return {
    submit: (request: Request) => {
      mutate({ request, keys, repository, scope: start() })
    },
    busy: isPending,
    issued: panel.issued,
    problem: error
      ? failure === "not-found"
        ? ("gone" as const)
        : failure === "unauthenticated"
          ? ("expired" as const)
          : ("failed" as const)
      : data === "issued"
        ? undefined
        : data,
    reset: () => {
      setPanel({ keys, issued: null })
      reset()
    },
  }
}
