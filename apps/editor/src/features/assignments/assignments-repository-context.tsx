import { createContext, use, type ReactNode } from "react"

import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"

/**
 * A tenant's roadmap assignments repository (STY-168 D5): in API mode the tenant's own,
 * the same each time it is asked for, and `null` outside any tenant and in Sheets mode,
 * which has no assignments.
 */
export type AssignmentsRepositoryFor = (
  tenantSlug: string | null,
) => RoadmapAssignmentsRepository | null

const AssignmentsRepositoryContext =
  createContext<AssignmentsRepositoryFor | null>(null)

export interface AssignmentsRepositoryProviderProps {
  /** Created by the composition root; tests pass a fake's. */
  repositoryFor: AssignmentsRepositoryFor
  children: ReactNode
}

export function AssignmentsRepositoryProvider({
  repositoryFor,
  children,
}: AssignmentsRepositoryProviderProps) {
  return (
    <AssignmentsRepositoryContext value={repositoryFor}>
      {children}
    </AssignmentsRepositoryContext>
  )
}

function useAssignmentsRepositoryFor(): AssignmentsRepositoryFor {
  const repositoryFor = use(AssignmentsRepositoryContext)
  if (!repositoryFor) {
    throw new Error(
      "useAssignmentsRepository must be used within an AssignmentsRepositoryProvider",
    )
  }
  return repositoryFor
}

/** The assignments repository of `tenantSlug`, or `null` where there is none. */
// eslint-disable-next-line react-refresh/only-export-components -- context and its hook belong together
export function useAssignmentsRepository(
  tenantSlug: string | null,
): RoadmapAssignmentsRepository | null {
  return useAssignmentsRepositoryFor()(tenantSlug)
}
