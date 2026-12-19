import {
  queryOptions,
  type QueryClient,
  type QueryKey,
  type RefetchOptions,
} from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import {
  authScopedQueryKey,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"

import { repositoryInScope } from "../repository-in-scope"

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
 * A roadmap query key's scope, its tenant (`null`: a Sheets key), and the part after
 * it: `["roadmaps", ...]`. `undefined` for a key that is not a roadmap's. A tenant's key
 * never has `"roadmaps"` where its tenant pair would start, so the two shapes can't be
 * confused.
 */
export function roadmapKeyScope(
  key: QueryKey,
): { tenantSlug: string | null; tail: QueryKey } | undefined {
  if (!isPrefixOf(authScopedQueryKey, key)) return undefined
  let rest = key.slice(authScopedQueryKey.length)
  let tenantSlug: string | null = null
  if (rest[0] === "tenant") {
    if (typeof rest[1] !== "string") return undefined
    tenantSlug = rest[1]
    rest = rest.slice(2)
  }
  return rest[0] === "roadmaps" ? { tenantSlug, tail: rest } : undefined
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

/** Refetch callback shape shared by roadmap publication review and unpublish hooks. */
export type RefetchRoadmap = () => Promise<{
  isError: boolean
  error?: unknown
  data?: Roadmap | null | undefined
}>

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
 * The roadmap list as cached under `tenantSlug` (`null`: Sheets mode), if it is read
 * (STY-198 D2: lets `HeldState` check cached `hasScratch` before dropping tenant data).
 */
export function cachedRoadmaps(
  queryClient: QueryClient,
  tenantSlug: string | null,
): readonly Roadmap[] | undefined {
  return queryClient.getQueryData<readonly Roadmap[]>(
    roadmapKeysFor(tenantSlug).list(),
  )
}

/**
 * Updates one roadmap's cached `hasScratch` presence under `tenantSlug` after a
 * confirmed server scratch read, sync, discard or save, preserving `dataUpdatedAt` and
 * without refetching the list (`STY-189` D12–D14). Enforces the domain invariant that
 * `!canEdit` never becomes `hasScratch: true`, and leaves the cached array untouched
 * when the list is unread, the roadmap is absent, or `hasScratch` already matches.
 */
export function patchCachedScratchPresence(
  queryClient: QueryClient,
  tenantSlug: string | null,
  roadmapId: string,
  hasScratch: boolean,
): void {
  const key = roadmapKeysFor(tenantSlug).list()
  const state = queryClient.getQueryState<readonly Roadmap[]>(key)
  if (state?.data === undefined) return
  const index = state.data.findIndex((each) => each.id === roadmapId)
  if (index === -1) return
  const current = state.data[index]
  if (current === undefined) return
  const nextHasScratch = current.canEdit ? hasScratch : false
  if (current.hasScratch === nextHasScratch) return
  const next = state.data.map((each) =>
    each.id === roadmapId ? { ...each, hasScratch: nextHasScratch } : each,
  )
  queryClient.setQueryData<readonly Roadmap[]>(key, next, {
    updatedAt: state.dataUpdatedAt,
  })
}

/**
 * A roadmap's items as cached under `tenantSlug` (`null`: Sheets mode), if they are read:
 * another tenant's roadmap of the same id is another roadmap (STY-129 S3).
 */
export function cachedRoadmapItems(
  queryClient: QueryClient,
  tenantSlug: string | null,
  roadmapId: string,
): readonly RoadmapItem[] | undefined {
  return queryClient.getQueryData<readonly RoadmapItem[]>(
    roadmapKeysFor(tenantSlug).items(roadmapId),
  )
}

/** Whether two query keys are the same, part by part. */
export function isKey(key: QueryKey, expected: QueryKey): boolean {
  return (
    key.length === expected.length &&
    key.every((part, index) => part === expected[index])
  )
}
