import { getContext, setContext } from "svelte"

import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"

import { useRoadmapScope } from "./roadmap-scope.svelte.ts"

/**
 * The roadmap repository for a scope (`RoadmapScope`): Sheets mode's one whatever the
 * scope, or, in API mode, the tenant's, and `null` outside any tenant (STY-117 D1). The
 * same scope gives the same repository, so a query built from it is not rebuilt.
 */
export type RoadmapRepositoryFor = (
  tenantSlug: string | null,
) => RoadmapRepository | null

const ROADMAP_REPOSITORY_KEY = Symbol("RoadmapRepositoryContext")

/** Provides the repository factory to descendant components. */
export function provideRoadmapRepository(
  repositoryFor: RoadmapRepositoryFor,
): RoadmapRepositoryFor {
  return setContext(ROADMAP_REPOSITORY_KEY, repositoryFor)
}

/**
 * The repository for each scope, for what reads a scope other than the tab's, such as the
 * write hold above the router, whose writes name their tenant (STY-129 S3).
 */
export function useRoadmapRepositoryFor(): RoadmapRepositoryFor {
  const repositoryFor = getContext<RoadmapRepositoryFor | undefined>(
    ROADMAP_REPOSITORY_KEY,
  )
  if (!repositoryFor) {
    throw new Error(
      "useRoadmapRepositoryFor must be used after provideRoadmapRepository()",
    )
  }
  return repositoryFor
}

/**
 * The data source for the tab's roadmaps, without knowing which one it is (ADR-002): the
 * one for the scope `useRoadmapKeys()` keys its reads under, so a tenant's data is read
 * from that tenant and cached under it alone (ADR-019 Option 14). `current` is `null`
 * when the scope has none, as API mode has outside any tenant: reads are then disabled
 * (`useEnabledWhileConnected`).
 */
export function useRoadmapRepository(): {
  readonly current: RoadmapRepository | null
} {
  const repositoryFor = useRoadmapRepositoryFor()
  const scope = useRoadmapScope()
  const repository = $derived(repositoryFor(scope.current))
  return {
    get current() {
      return repository
    },
  }
}
