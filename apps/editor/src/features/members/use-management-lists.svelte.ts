import {
  createQueries,
  queryOptions,
  type CreateQueryResult,
} from "@tanstack/svelte-query"

import type { Invitation, MemberRole } from "@/domain/members/invitation"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import { isAppError } from "@/lib/errors"

import {
  useManagementRefusal,
  useMembersKeys,
} from "./members-queries.svelte.ts"
import { useMembersRepository } from "./members-repository-context.svelte.ts"

/**
 * Only observe an Admin list while the directory and session grant access.
 * A disabled observer would recreate an empty cache entry after a purge.
 */
function useMemberRoles(getSlug: () => string, getAllowed: () => boolean) {
  const repository = useMembersRepository(getSlug)
  const keys = useMembersKeys(getSlug)
  const auth = useAuth()
  return createQueries(() => {
    const repo = repository.current
    const options = queryOptions({
      queryKey: keys.current.roles(),
      queryFn: ({ signal }) => {
        if (!repo) throw new Error("No roles outside a tenant")
        return repo.listRoles({ signal })
      },
      enabled: auth.state.status === "connected",
      notifyOnChangeProps: "all",
    })
    const queries: (typeof options)[] = getAllowed() ? [options] : []
    return { queries }
  })
}

function useInvitations(getSlug: () => string, getAllowed: () => boolean) {
  const repository = useMembersRepository(getSlug)
  const keys = useMembersKeys(getSlug)
  const auth = useAuth()
  return createQueries(() => {
    const repo = repository.current
    const options = queryOptions({
      queryKey: keys.current.invitations(),
      queryFn: ({ signal }) => {
        if (!repo) throw new Error("No invitations outside a tenant")
        return repo.listInvitations({ signal })
      },
      enabled: auth.state.status === "connected",
      notifyOnChangeProps: "all",
    })
    const queries: (typeof options)[] = getAllowed() ? [options] : []
    return { queries }
  })
}

export interface ManagementLists {
  readonly roles: CreateQueryResult<MemberRole[]> | undefined
  readonly invitations: CreateQueryResult<Invitation[]> | undefined
  readonly refused: boolean
}

/**
 * The roles and invitations an Admin reads (STY-179), for Invite and `Manage member`
 * alike, and whether the API refused either, so the person no longer manages members.
 */
export function useManagementLists(
  tenantSlug: string | (() => string),
  allowed: boolean | (() => boolean),
): ManagementLists {
  const getSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug
  const getAllowed = typeof allowed === "function" ? allowed : () => allowed

  const rolesQueries = useMemberRoles(getSlug, getAllowed)
  const invitationsQueries = useInvitations(getSlug, getAllowed)
  const keys = useMembersKeys(getSlug)
  const refuse = useManagementRefusal()

  const refused = $derived(
    [rolesQueries[0]?.error, invitationsQueries[0]?.error].some(
      (error) => isAppError(error) && error.kind === "forbidden",
    ),
  )

  $effect(() => {
    if (refused) refuse(keys.current)
  })

  return {
    get roles() {
      return rolesQueries[0]
    },
    get invitations() {
      return invitationsQueries[0]
    },
    get refused() {
      return refused
    },
  }
}
