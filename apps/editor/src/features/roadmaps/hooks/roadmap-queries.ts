import {
  queryOptions,
  type QueryClient,
  type QueryKey,
  type RefetchOptions,
} from "@tanstack/react-query"

import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { authScopedQueryKey } from "@/features/auth/auth-scoped-queries"

import { repositoryInScope } from "../repository-in-scope"

/**
 * The root of a tenant's roadmap data: what the tenant's removal drops, and the prefix of
 * every key `roadmapKeysFor` builds for it (STY-109 D12).
 */
export function tenantQueryKey(tenantSlug: string) {
  return [...authScopedQueryKey, "tenant", tenantSlug] as const
}

/**
 * Query keys for roadmap data, under the API tenant they were read from, or none
 * (`null`: Sheets mode, which keeps the keys it always had, or API mode outside a tenant,
 * which reads nothing under them). They extend the auth-scoped
 * root, so disconnecting drops them (ADR-003), and a tenant's data never shows under
 * another tenant's address.
 */
export function roadmapKeysFor(tenantSlug: string | null) {
  const all =
    tenantSlug === null
      ? ([...authScopedQueryKey, "roadmaps"] as const)
      : ([...tenantQueryKey(tenantSlug), "roadmaps"] as const)
  return {
    all,
    list: () => [...all, "list"] as const,
    items: (roadmapId: string) => [...all, "items", roadmapId] as const,
    families: () => [...all, "families"] as const,
    categories: () => [...all, "categories"] as const,
    organisations: () => [...all, "organisations"] as const,
  }
}

export type RoadmapKeys = ReturnType<typeof roadmapKeysFor>

/**
 * The part of a roadmap query key after its scope: `["roadmaps", ...]` for a Sheets key,
 * or after the tenant's `"tenant", <slug>` pair for an API one. `undefined` for a key
 * that is not a roadmap's. A tenant's key never has `"roadmaps"` where its tenant pair
 * would start, so the two shapes can't be confused.
 */
export function roadmapKeyTail(key: QueryKey): QueryKey | undefined {
  if (!isPrefixOf(authScopedQueryKey, key)) return undefined
  let rest = key.slice(authScopedQueryKey.length)
  if (rest[0] === "tenant") rest = rest.slice(2)
  return rest[0] === "roadmaps" ? rest : undefined
}

function isPrefixOf(prefix: QueryKey, key: QueryKey): boolean {
  return prefix.every((part, index) => key[index] === part)
}

/**
 * A Refresh's refetch options: it joins a read already under way rather than restart it,
 * as reconnecting starts one before a Refresh that asked to reconnect carries on
 * (STY-057).
 */
export const JOIN_READ = { cancelRefetch: false } satisfies RefetchOptions

/**
 * The listed roadmaps, in source order. `staleTime` and retries come from the query
 * client's defaults; TanStack Query's abort signal cancels superseded requests.
 */
export function roadmapListQueryOptions(
  repository: RoadmapRepository | null,
  keys: RoadmapKeys,
) {
  return queryOptions({
    queryKey: keys.list(),
    queryFn: ({ signal }) =>
      repositoryInScope(repository).listRoadmaps({ signal }),
  })
}

/** One roadmap's items, in source order; defaults as for the list. */
export function roadmapItemsQueryOptions(
  repository: RoadmapRepository | null,
  keys: RoadmapKeys,
  roadmapId: string,
) {
  return queryOptions({
    queryKey: keys.items(roadmapId),
    queryFn: ({ signal }) =>
      repositoryInScope(repository).listRoadmapItems(roadmapId, { signal }),
  })
}

/** The family list, in source order; `null` without one (ADR-013). Defaults as for the list. */
export function familyListQueryOptions(
  repository: RoadmapRepository | null,
  keys: RoadmapKeys,
) {
  return queryOptions({
    queryKey: keys.families(),
    queryFn: ({ signal }) =>
      repositoryInScope(repository).listFamilies({ signal }),
  })
}

/** The category list, in source order; `null` without one (ADR-013). Defaults as for the list. */
export function categoryListQueryOptions(
  repository: RoadmapRepository | null,
  keys: RoadmapKeys,
) {
  return queryOptions({
    queryKey: keys.categories(),
    queryFn: ({ signal }) =>
      repositoryInScope(repository).listCategories({ signal }),
  })
}

/**
 * The organisation list, in no promised order (ADR-014): sort it with
 * `sortOrganisations`. Defaults as for the list.
 */
export function organisationListQueryOptions(
  repository: RoadmapRepository | null,
  keys: RoadmapKeys,
) {
  return queryOptions({
    queryKey: keys.organisations(),
    queryFn: ({ signal }) =>
      repositoryInScope(repository).listOrganisations({ signal }),
  })
}

/**
 * A roadmap's items as cached under whichever scope they were read under (Sheets or a
 * tenant), the first held: a roadmap's items are read under one scope at a time.
 */
export function cachedRoadmapItems(
  queryClient: QueryClient,
  roadmapId: string,
): readonly RoadmapItem[] | undefined {
  const cached = queryClient.getQueriesData<readonly RoadmapItem[]>({
    predicate: ({ queryKey }) => isItemsOf(queryKey, roadmapId),
  })
  return cached.find(([, items]) => items !== undefined)?.[1]
}

function isItemsOf(key: QueryKey, roadmapId: string): boolean {
  const tail = roadmapKeyTail(key)
  return tail !== undefined && isKey(tail, ["roadmaps", "items", roadmapId])
}

/** Whether two query keys are the same, part by part. */
export function isKey(key: QueryKey, expected: QueryKey): boolean {
  return (
    key.length === expected.length &&
    key.every((part, index) => part === expected[index])
  )
}
