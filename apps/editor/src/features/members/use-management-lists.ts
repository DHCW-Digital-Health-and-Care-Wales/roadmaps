import { queryOptions, useQueries } from "@tanstack/react-query"
import { useEffect } from "react"

import { useAuth } from "@/features/auth/use-auth"
import { isAppError } from "@/lib/errors"

import { membersKeysFor, useManagementRefusal } from "./members-queries"
import { useMembersRepository } from "./members-repository-context"

/** Only observe an Admin list while the directory and session grant access.
 * A disabled observer would recreate an empty cache entry after a purge.
 */
function useMemberRoles(tenantSlug: string, allowed: boolean) {
  const repository = useMembersRepository(tenantSlug)
  const enabled = useAuth().state.status === "connected"
  // Declared right before `keys.roles()` so React Compiler folds it into `options`.
  const keys = membersKeysFor(tenantSlug)
  const options = queryOptions({
    queryKey: keys.roles(),
    queryFn: ({ signal }) => {
      if (!repository) throw new Error("No roles outside a tenant")
      return repository.listRoles({ signal })
    },
    enabled,
  })
  const queries = allowed ? [options] : []
  return useQueries({ queries })[0]
}

function useInvitations(tenantSlug: string, allowed: boolean) {
  const repository = useMembersRepository(tenantSlug)
  const enabled = useAuth().state.status === "connected"
  // Declared right before `keys.invitations()` so React Compiler folds it into `options`.
  const keys = membersKeysFor(tenantSlug)
  const options = queryOptions({
    queryKey: keys.invitations(),
    queryFn: ({ signal }) => {
      if (!repository) throw new Error("No invitations outside a tenant")
      return repository.listInvitations({ signal })
    },
    enabled,
  })
  const queries = allowed ? [options] : []
  return useQueries({ queries })[0]
}

export type ManagementLists = ReturnType<typeof useManagementLists>

/**
 * The roles and invitations an Admin reads (STY-179), for Invite and `Manage member`
 * alike, and whether the API refused either, so the person no longer manages members.
 */
export function useManagementLists(tenantSlug: string, allowed: boolean) {
  const roles = useMemberRoles(tenantSlug, allowed)
  const invitations = useInvitations(tenantSlug, allowed)
  const keys = membersKeysFor(tenantSlug)
  const refuse = useManagementRefusal()
  const refused = [roles?.error, invitations?.error].some(
    (error) => isAppError(error) && error.kind === "forbidden",
  )
  useEffect(() => {
    if (refused) refuse(keys)
  }, [refused, refuse, keys])
  return { roles, invitations, refused }
}
