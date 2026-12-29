import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
} from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  SNAPSHOT_HISTORY_PAGE_SIZE,
  type RoadmapSnapshotMetadata,
  type SnapshotHistoryFilter,
} from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListSnapshotsOutcome,
  ReadSnapshotOutcome,
  RoadmapSnapshotsRepository,
} from "@/domain/roadmap/roadmap-snapshots-repository"
import {
  authScopedQueryKey,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"

/**
 * Query keys for saved roadmap snapshots and paginated history, isolated by
 * authenticated person, tenant, roadmap, filter and snapshot ID (STY-188 D14,
 * STY-229 D1). Extends `tenantQueryKey` (and therefore `authScopedQueryKey`) so
 * sign-out, person-mismatch and tenant-removal drop every cached snapshot, while
 * staying outside `roadmapKeysFor` / `roadmapKeyScope` so snapshot reads never
 * overwrite or invalidate draft content.
 */
export function snapshotKeysFor(
  personId: string | null,
  tenantSlug: string | null,
) {
  const prefix = [...snapshotsKey(tenantSlug), personId ?? ""] as const
  return {
    roadmap: (roadmapId: string) => [...prefix, roadmapId] as const,
    detail: (roadmapId: string, snapshotId: string) =>
      [...prefix, roadmapId, "detail", snapshotId] as const,
    lists: (roadmapId: string) => [...prefix, roadmapId, "list"] as const,
    list: (roadmapId: string, filter: SnapshotHistoryFilter) =>
      [...prefix, roadmapId, "list", filter] as const,
    /** The saves that changed one item (STY-282). */
    itemHistory: (roadmapId: string, itemId: string) =>
      [...prefix, roadmapId, "list", "item", itemId] as const,
    /** What **Compare with…** offers beside one version (STY-286). */
    offers: (roadmapId: string, snapshotId: string) =>
      [...prefix, roadmapId, "list", "offers", snapshotId] as const,
  }
}

/** The root of every snapshot's key in a scope, whoever read it. */
function snapshotsKey(tenantSlug: string | null) {
  return tenantSlug === null
    ? ([...authScopedQueryKey, "snapshots"] as const)
    : ([...tenantQueryKey(tenantSlug), "snapshots"] as const)
}

export type SnapshotKeys = ReturnType<typeof snapshotKeysFor>

/**
 * Single saved snapshot detail query (`GET …/snapshots/{snapshotId}`, STY-229 S2).
 * Never polls in the background (`STY-191`).
 */
export function roadmapSnapshotQueryOptions(
  repository: RoadmapSnapshotsRepository | null,
  keys: SnapshotKeys,
  roadmap: Pick<Roadmap, "id" | "itemsLocation"> | null,
  snapshotId: string,
) {
  return queryOptions({
    queryKey: keys.detail(roadmap?.id ?? "", snapshotId),
    queryFn: ({ signal }) => {
      if (!repository || !roadmap) {
        throw new Error(
          "roadmapSnapshotQueryOptions ran without a snapshots repository or loaded roadmap",
        )
      }
      return repository.getSnapshot(roadmap, snapshotId, {
        signal,
      })
    },
    refetchInterval: false as const,
  })
}

/**
 * Paginated snapshot history query (`GET …/snapshots`, STY-223, STY-188 D12, D14).
 * Keeps each filter's cursor stream under its own key (`list(roadmapId, filter)`)
 * so `"all"` and `"published"` cursors never mix, requests ten rows per page, and
 * never polls in the background (`STY-191`).
 */
export function roadmapSnapshotsInfiniteQueryOptions(
  repository: RoadmapSnapshotsRepository | null,
  keys: SnapshotKeys,
  roadmap: Pick<Roadmap, "id" | "itemsLocation"> | null,
  filter: SnapshotHistoryFilter,
) {
  return infiniteQueryOptions({
    queryKey: keys.list(roadmap?.id ?? "", filter),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!repository || !roadmap) {
        throw new Error(
          "roadmapSnapshotsInfiniteQueryOptions ran without a snapshots repository or loaded roadmap",
        )
      }
      return repository.listSnapshots(roadmap, {
        filter,
        limit: SNAPSHOT_HISTORY_PAGE_SIZE,
        beforeRevision: pageParam,
        signal,
      })
    },
    getNextPageParam: (lastPage) =>
      lastPage.status === "loaded"
        ? (lastPage.page.nextBeforeRevision ?? undefined)
        : undefined,
    refetchInterval: false as const,
  })
}

/**
 * The saves that changed one item, page by page (STY-282). Read afresh each time its panel
 * opens, so nothing is kept of it once closed.
 */
export function itemHistoryInfiniteQueryOptions(
  repository: RoadmapSnapshotsRepository | null,
  keys: SnapshotKeys,
  roadmap: Pick<Roadmap, "id" | "itemsLocation">,
  itemId: string,
) {
  return infiniteQueryOptions({
    queryKey: keys.itemHistory(roadmap.id, itemId),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!repository) {
        throw new Error(
          "itemHistoryInfiniteQueryOptions ran without a snapshots repository",
        )
      }
      return repository.listItemHistory(roadmap, itemId, {
        beforeRevision: pageParam,
        signal,
      })
    },
    getNextPageParam: (lastPage) =>
      lastPage.status === "loaded"
        ? (lastPage.page.nextBeforeRevision ?? undefined)
        : undefined,
    refetchInterval: false as const,
    gcTime: 0,
  })
}

/**
 * Looks up metadata for `snapshotId` from already-loaded snapshot detail or history
 * pages in the query cache without issuing any network fetch (`3R2` unreadable recovery
 * and `STY-218` D3 replaced-version summary).
 */
export function cachedSnapshotMetadata(
  queryClient: QueryClient,
  keys: SnapshotKeys,
  roadmapId: string,
  snapshotId: string,
): RoadmapSnapshotMetadata | undefined {
  const detail = queryClient.getQueryData<ReadSnapshotOutcome>(
    keys.detail(roadmapId, snapshotId),
  )
  if (detail?.status === "loaded") return detail.snapshot
  for (const filter of ["all", "published"] as const) {
    const data = queryClient.getQueryData<
      InfiniteData<ListSnapshotsOutcome, number | undefined>
    >(keys.list(roadmapId, filter))
    if (!data) continue
    for (const page of data.pages) {
      if (page.status !== "loaded") continue
      const match = page.page.snapshots.find(
        (snapshot) => snapshot.id.toLowerCase() === snapshotId.toLowerCase(),
      )
      if (match) return match
    }
  }
  return undefined
}

/**
 * Invalidates every cached snapshot query (detail, both history filters and what
 * **Compare with…** offers) for one roadmap under `(personId, tenantSlug)` without
 * touching draft `roadmapKeysFor` (`STY-188` D14). Inactive queries are merely marked
 * stale (zero idle requests).
 */
export function invalidateRoadmapSnapshots(
  queryClient: QueryClient,
  personId: string | null,
  tenantSlug: string | null,
  roadmapId: string,
): Promise<void> {
  if (tenantSlug === null || personId === null) return Promise.resolve()
  return queryClient.invalidateQueries({
    queryKey: snapshotKeysFor(personId, tenantSlug).roadmap(roadmapId),
  })
}

/**
 * Invalidates only what is listed of one roadmap's snapshots, the history lists (`all`
 * and `published`) and what **Compare with…** offers, without refetching an
 * already-explicitly-refetched detail query.
 */
export function invalidateRoadmapSnapshotLists(
  queryClient: QueryClient,
  personId: string | null,
  tenantSlug: string | null,
  roadmapId: string,
): Promise<void> {
  if (tenantSlug === null || personId === null) return Promise.resolve()
  return queryClient.invalidateQueries({
    queryKey: snapshotKeysFor(personId, tenantSlug).lists(roadmapId),
  })
}

/**
 * Marks every snapshot cached for a tenant stale, whichever roadmap's, once a change to a
 * shared list may have renamed what they show (STY-274). Only one a page is showing is
 * read again at once.
 */
export function invalidateTenantSnapshots(
  queryClient: QueryClient,
  tenantSlug: string | null,
): Promise<void> {
  if (tenantSlug === null) return Promise.resolve()
  return queryClient.invalidateQueries({
    queryKey: snapshotsKey(tenantSlug),
  })
}
