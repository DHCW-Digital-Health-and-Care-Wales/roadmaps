import { getContext, setContext } from "svelte"

import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"

/**
 * A tenant's roadmap assignments repository (STY-168 D5): in API mode the tenant's own,
 * the same each time it is asked for, and `null` outside any tenant and in Sheets mode,
 * which has no assignments.
 */
export type AssignmentsRepositoryFor = (
  tenantSlug: string | null,
) => RoadmapAssignmentsRepository | null

const ASSIGNMENTS_REPOSITORY_KEY = Symbol("AssignmentsRepositoryContext")

/** Provides the assignments repository factory to descendant components. */
export function provideAssignmentsRepository(
  repositoryFor: AssignmentsRepositoryFor,
): AssignmentsRepositoryFor {
  return setContext(ASSIGNMENTS_REPOSITORY_KEY, repositoryFor)
}

/** Reads the assignments repository factory; throws outside `provideAssignmentsRepository()`. */
function useAssignmentsRepositoryFor(): AssignmentsRepositoryFor {
  const repositoryFor = getContext<AssignmentsRepositoryFor | undefined>(
    ASSIGNMENTS_REPOSITORY_KEY,
  )
  if (!repositoryFor) {
    throw new Error(
      "useAssignmentsRepository must be used within an AssignmentsRepositoryProvider",
    )
  }
  return repositoryFor
}

/** The assignments repository of `tenantSlug`, or `null` where there is none, reactive to slug changes. */
export function useAssignmentsRepository(
  tenantSlug: string | null | (() => string | null),
): { readonly current: RoadmapAssignmentsRepository | null } {
  const repositoryFor = useAssignmentsRepositoryFor()
  const getSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug
  const repository = $derived(repositoryFor(getSlug()))
  return {
    get current() {
      return repository
    },
  }
}
