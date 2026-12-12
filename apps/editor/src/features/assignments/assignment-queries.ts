import { skipToken, useQuery, type UseQueryResult } from "@tanstack/react-query"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import {
  authScopedQueryKey,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"
import { useAuth } from "@/features/auth/use-auth"

import { useAssignmentsRepository } from "./assignments-repository-context"

/**
 * The key of a tenant's assignments read, under the tenant's root (STY-168 D7), so a
 * sign-out and the tenant's removal from the session drop it, as they drop its roadmaps
 * and members.
 */
export function assignmentKeysFor(tenantSlug: string) {
  return [...tenantQueryKey(tenantSlug), "roadmap-assignments"] as const
}

/**
 * Where a scope with no assignments keeps its never-run query: under the person's root
 * too, so it would go with a sign-out however a repository came to be wired.
 */
const NO_TENANT_KEY = [...authScopedQueryKey, "roadmap-assignments"] as const

/**
 * The tenant's assignments (STY-177), read while connected and only where the tenant has
 * an assignments repository: never in Sheets mode, nor outside a tenant. Cached data
 * stays readable while the session is expired, as for a roadmap read. Refetch it only
 * where `available`: with no repository there is nothing to read.
 */
export function useRoadmapAssignments(tenantSlug: string | null): {
  readonly available: boolean
  readonly query: UseQueryResult<RoadmapAssignments>
} {
  const repository = useAssignmentsRepository(tenantSlug)
  const connected = useAuth().state.status === "connected"
  const query = useQuery({
    queryKey:
      tenantSlug === null ? NO_TENANT_KEY : assignmentKeysFor(tenantSlug),
    queryFn: repository
      ? ({ signal }) => repository.listAssignments({ signal })
      : skipToken,
    enabled: connected,
  })
  return { available: repository !== null, query }
}
