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
    tags: () => [...all, "tags"] as const,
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
 * The tenant's tags to suggest, in the order to offer them; `null` without a list of
 * them (STY-253). Defaults as for the list.
 */
export function tagListQueryOptions(
  repository: RoadmapRepository | null,
  keys: RoadmapKeys,
) {
  return queryOptions({
    queryKey: keys.tags(),
    queryFn: ({ signal }) => repositoryInScope(repository).listTags({ signal }),
  })
}

/**
 * Marks the tenant's tags out of date once a write may have changed them (STY-253 D6),
 * reading them again at once only while a dialog offers them. A read already under way
 * is let go first: begun before the write, it would settle after this and pass the older
 * tags off as fresh.
 */
export function invalidateTags(
  queryClient: QueryClient,
  keys: RoadmapKeys,
): void {
  const tags = { queryKey: keys.tags(), exact: true }
  void queryClient.cancelQueries(tags, { silent: true, revert: true })
  void queryClient.invalidateQueries(tags)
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
 * Provenance of a confirmed server scratch-presence report (`STY-189` S5, D11–D13).
 *
 * - `"write"` (`PUT`, `DELETE`, `POST …/save` / `…/save-and-publish`): mutates server
 *   state, always applies, and supersedes any overlapping older in-flight list read.
 * - `"read"` (`GET …/scratch`, `checkPrivateEdits`): observed server state at or after
 *   it started; ignored if a newer list observation has already updated the cache.
 */
export type ScratchPresenceConfirmation =
  | { readonly origin: "write" }
  | { readonly origin: "read"; readonly listRevisionAtStart: number }

/**
 * Monotonic observation count of `tenantSlug`'s cached roadmap list (`dataUpdateCount`,
 * incremented by real list fetches and whole-roadmap cache replacements, untouched by
 * `patchCachedScratchPresence`). Used to detect when a fresh list read supersedes a
 * delayed scratch read (`STY-189` S5, D11).
 */
export function cachedRoadmapListRevision(
  queryClient: QueryClient,
  tenantSlug: string | null,
): number {
  return (
    queryClient.getQueryState(roadmapKeysFor(tenantSlug).list())
      ?.dataUpdateCount ?? 0
  )
}

/**
 * Updates one roadmap's cached `hasScratch` presence under `tenantSlug` after a
 * confirmed server scratch read, sync, discard or save, preserving `dataUpdatedAt`,
 * `dataUpdateCount`, any active list-refresh error (`status: "error"`, `error`), and
 * session-end invalidation (`isInvalidated: true`), without refetching the list on the
 * common path (`STY-189` S5, D11–D14). Enforces the cache invariant that `!canEdit`
 * never becomes `hasScratch: true`, ignores delayed scratch reads superseded by a newer
 * list observation, and on confirmed writes supersedes an already in-flight list read so
 * an older GET cannot overwrite the newer confirmed server state.
 */
export function patchCachedScratchPresence(
  queryClient: QueryClient,
  tenantSlug: string | null,
  roadmapId: string,
  hasScratch: boolean,
  confirmation: ScratchPresenceConfirmation,
): void {
  const key = roadmapKeysFor(tenantSlug).list()
  const query = queryClient
    .getQueryCache()
    .find<readonly Roadmap[]>({ queryKey: key, exact: true })
  if (query?.state.data === undefined) return
  if (
    confirmation.origin === "read" &&
    query.state.dataUpdateCount !== confirmation.listRevisionAtStart
  ) {
    return
  }
  const index = query.state.data.findIndex((each) => each.id === roadmapId)
  if (index === -1) return
  const current = query.state.data[index]
  if (current === undefined) return
  const nextHasScratch = current.canEdit ? hasScratch : false
  if (current.hasScratch === nextHasScratch) return
  const supersede =
    confirmation.origin === "write" && query.state.fetchStatus === "fetching"
  const active = query.isActive()
  const next = query.state.data.map((each) =>
    each.id === roadmapId ? { ...each, hasScratch: nextHasScratch } : each,
  )
  // If an inactive list read was already in flight before a confirmed write settled,
  // cancel it first so `revert: true` resets `fetchStatus` to `"idle"` synchronously.
  if (supersede && !active) {
    void queryClient.cancelQueries(
      { queryKey: key, exact: true },
      { silent: true, revert: true },
    )
  }
  // Merge only `data` via `Query.setState` rather than `setQueryData`, which would clear
  // an active refresh error and `isInvalidated`, and leave `dataUpdateCount` untouched
  // so real list observations stay distinguishable from scratch patches.
  query.setState({ data: next })
  // Supersede an overlapping pre-write list read so its older answer cannot overwrite
  // the confirmed presence (refetching active queries and marking inactive ones stale).
  if (supersede) {
    void queryClient.invalidateQueries({
      queryKey: key,
      exact: true,
      refetchType: active ? "active" : "none",
    })
  }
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
