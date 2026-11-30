import { createContext, use, useMemo } from "react"

import { roadmapKeysFor, type RoadmapKeys } from "./hooks/roadmap-queries"

/**
 * The tenant slug the tab's roadmap reads belong to, or `null` in Sheets mode. Provided
 * from the root route; without a provider, reads take the Sheets keys.
 */
export const RoadmapScopeContext = createContext<string | null>(null)

/**
 * The roadmap query keys for the tab's scope, stable while the scope stays the same, so
 * a query built from them is not rebuilt on every render.
 */
export function useRoadmapKeys(): RoadmapKeys {
  const tenantSlug = use(RoadmapScopeContext)
  return useMemo(() => roadmapKeysFor(tenantSlug), [tenantSlug])
}
