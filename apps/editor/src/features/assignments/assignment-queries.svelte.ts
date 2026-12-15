import {
  createQuery,
  skipToken,
  type CreateQueryResult,
} from "@tanstack/svelte-query"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import {
  authScopedQueryKey,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"

import { useAssignmentsRepository } from "./assignments-repository-context.svelte.ts"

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
export function useRoadmapAssignments(
  tenantSlug: string | null | (() => string | null),
): {
  readonly available: boolean
  readonly query: CreateQueryResult<RoadmapAssignments>
} {
  const getSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug
  const repository = useAssignmentsRepository(getSlug)
  const auth = useAuth()
  const query = createQuery(() => {
    const slug = getSlug()
    const repo = repository.current
    return {
      queryKey: slug === null ? NO_TENANT_KEY : assignmentKeysFor(slug),
      queryFn: repo
        ? ({ signal }) => repo.listAssignments({ signal })
        : skipToken,
      enabled: auth.state.status === "connected",
    }
  })
  return {
    get available() {
      return repository.current !== null
    },
    query,
  }
}
