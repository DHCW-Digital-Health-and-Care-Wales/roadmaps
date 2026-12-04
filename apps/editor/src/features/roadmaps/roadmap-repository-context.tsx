import { createContext, use, type ReactNode } from "react"

import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"

import { RoadmapScopeContext } from "./roadmap-scope"

/**
 * The roadmap repository for a scope (`RoadmapScopeContext`): Sheets mode's one whatever
 * the scope, or, in API mode, the tenant's, and `null` outside any tenant (STY-117 D1).
 * The same scope gives the same repository, so a query built from it is not rebuilt.
 */
export type RoadmapRepositoryFor = (
  tenantSlug: string | null,
) => RoadmapRepository | null

const RoadmapRepositoryContext = createContext<RoadmapRepositoryFor | null>(
  null,
)

export interface RoadmapRepositoryProviderProps {
  /** Created by the composition root; tests pass an in-memory repository's. */
  repositoryFor: RoadmapRepositoryFor
  children: ReactNode
}

export function RoadmapRepositoryProvider({
  repositoryFor,
  children,
}: RoadmapRepositoryProviderProps) {
  return (
    <RoadmapRepositoryContext value={repositoryFor}>
      {children}
    </RoadmapRepositoryContext>
  )
}

/**
 * The repository for each scope, for what reads a scope other than the tab's, such as the
 * write hold above the router, whose writes name their tenant (STY-129 S3).
 */
// eslint-disable-next-line react-refresh/only-export-components -- context and its hooks belong together
export function useRoadmapRepositoryFor(): RoadmapRepositoryFor {
  const repositoryFor = use(RoadmapRepositoryContext)
  if (!repositoryFor) {
    throw new Error(
      "useRoadmapRepositoryFor must be used within a RoadmapRepositoryProvider",
    )
  }
  return repositoryFor
}

/**
 * The data source for the tab's roadmaps, without knowing which one it is (ADR-002): the
 * one for the scope `useRoadmapKeys()` keys its reads under, so a tenant's data is read
 * from that tenant and cached under it alone (ADR-019 Option 14). `null` when the scope
 * has none, as API mode has outside any tenant: reads are then disabled
 * (`useEnabledWhileConnected`).
 */
// eslint-disable-next-line react-refresh/only-export-components -- context and its hook belong together
export function useRoadmapRepository(): RoadmapRepository | null {
  return useRoadmapRepositoryFor()(use(RoadmapScopeContext))
}
