import { createContext, use } from "react"

import { roadmapKeysFor, type RoadmapKeys } from "./hooks/roadmap-queries"

/**
 * The tenant slug the tab's roadmap reads belong to, or `null`: Sheets mode, which has no
 * tenants, or API mode outside any tenant, which has no repository and so reads nothing
 * (STY-117 D1). Provided from the root route; without a provider, reads take the Sheets
 * keys.
 */
export const RoadmapScopeContext = createContext<string | null>(null)

/**
 * The tenant slug the tab's roadmap reads belong to, or `null` (Sheets / outside a tenant).
 * Temporary wrapper while `babel-plugin-react-compiler@1.0.0` ignores bare `use()` in hook
 * inference; inline once the compiler recognises `use()`.
 */
export function useRoadmapScope(): string | null {
  return use(RoadmapScopeContext)
}

/**
 * The roadmap query keys for the tab's scope, stable while the scope stays the same, so
 * a query built from them is not rebuilt on every render. Calls `useRoadmapScope()` rather
 * than bare `use()` directly so `babel-plugin-react-compiler` infers this as a hook and
 * memoises the returned object.
 */
export function useRoadmapKeys(): RoadmapKeys {
  const tenantSlug = useRoadmapScope()
  return roadmapKeysFor(tenantSlug)
}
