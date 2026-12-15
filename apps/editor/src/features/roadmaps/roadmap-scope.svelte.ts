import { getContext, setContext } from "svelte"

import { roadmapKeysFor, type RoadmapKeys } from "./hooks/roadmap-queries"

/**
 * The tenant slug the tab's roadmap reads belong to, or `null`: Sheets mode, which has no
 * tenants, or API mode outside any tenant, which has no repository and so reads nothing
 * (STY-117 D1).
 */
export interface RoadmapScope {
  readonly current: string | null
}

const ROADMAP_SCOPE_KEY = Symbol("RoadmapScopeContext")
const NO_SCOPE: RoadmapScope = { current: null }

/**
 * Provides the tab's tenant scope (`null` in Sheets mode or outside a tenant), set from
 * the root layout.
 */
export function setRoadmapScope(
  getTenantSlug: () => string | null,
): RoadmapScope {
  const scope: RoadmapScope = {
    get current() {
      return getTenantSlug()
    },
  }
  return setContext(ROADMAP_SCOPE_KEY, scope)
}

/**
 * The tab's tenant scope, reactive to tenant switches; `{ current: null }` when unset
 * (Sheets keys).
 */
export function useRoadmapScope(): RoadmapScope {
  return getContext<RoadmapScope | undefined>(ROADMAP_SCOPE_KEY) ?? NO_SCOPE
}

/**
 * The roadmap query keys for the tab's scope, memoised per scope and reactive to tenant
 * switches, so a query built from them updates when the tenant changes.
 */
export function useRoadmapKeys(): { readonly current: RoadmapKeys } {
  const scope = useRoadmapScope()
  const keys = $derived(roadmapKeysFor(scope.current))
  return {
    get current() {
      return keys
    },
  }
}
