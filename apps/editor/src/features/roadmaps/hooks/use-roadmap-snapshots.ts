import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { use, useEffect, useRef } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { SnapshotHistoryFilter } from "@/domain/roadmap/roadmap-snapshot"
import { useAuth } from "@/features/auth/use-auth"
import { useSessionCheck } from "@/features/auth/use-session-check"

import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"
import { JOIN_READ } from "./roadmap-queries"
import {
  roadmapSnapshotsInfiniteQueryOptions,
  snapshotKeysFor,
} from "./snapshot-queries"
import { useRoadmapsProblem } from "./use-roadmaps-problem"

export interface UseRoadmapSnapshotsOptions {
  /** Called once when the history panel mounts while connected to reconcile sibling page queries (`S8`, `D14`). */
  readonly onReopenRefresh?: (() => void) | undefined
}

/**
 * Reads paginated snapshot history for `roadmap` under one filter (`"all"` or
 * `"published"`), owning the read's query, session-recheck and cache policy (`STY-188`
 * S1, S7, S8, D12, D14):
 *
 * - Isolated by person, tenant, roadmap and filter (never mixing cursors across filters,
 *   never touching draft caches, never polling in the background, disabled in Sheets mode).
 * - Keeps loaded pages visible while expired (`heldApiSessionOf` keeps `personId` stable
 *   across `connected → expired → connected` for the same person, `3R3`).
 * - Reconciles cached pages in place on panel reopen and when switching to a previously
 *   cached filter without double-fetching uncached first opens.
 * - On a refused read (`403`/`404` mapped to non-disclosing `not-found`), rechecks the
 *   session (`STY-113` D15) and removes the sibling filter's cached rows so switching
 *   back cannot resurface stale history.
 */
export function useRoadmapSnapshots(
  roadmap: Pick<Roadmap, "id" | "itemsLocation">,
  filter: SnapshotHistoryFilter,
  options: UseRoadmapSnapshotsOptions = {},
) {
  const { onReopenRefresh } = options
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const repository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId ?? null
  const connected = state.status === "connected"
  const keys = snapshotKeysFor(personId, tenantSlug)

  const query = useInfiniteQuery({
    ...roadmapSnapshotsInfiniteQueryOptions(repository, keys, roadmap, filter),
    enabled: connected && repository !== null && personId !== null,
  })
  const problem = useRoadmapsProblem(query.error)
  const notFound =
    query.data?.pages.some((page) => page.status === "not-found") ?? false

  const reopenedRef = useRef(false)
  const reconciledFiltersRef = useRef(new Set<SnapshotHistoryFilter>())

  useSessionCheck(connected && notFound, query.dataUpdatedAt, 0)
  useEffect(() => {
    if (!notFound || personId === null || tenantSlug === null) return
    const sibling: SnapshotHistoryFilter =
      filter === "all" ? "published" : "all"
    reconciledFiltersRef.current.delete(sibling)
    queryClient.removeQueries({
      queryKey: snapshotKeysFor(personId, tenantSlug).list(roadmap.id, sibling),
      exact: true,
    })
  }, [filter, notFound, personId, queryClient, roadmap.id, tenantSlug])

  const hasCachedPages = query.data !== undefined
  const refetchHistory = query.refetch
  useEffect(() => {
    if (!connected) return
    if (!reopenedRef.current) {
      reopenedRef.current = true
      onReopenRefresh?.()
    }
    if (reconciledFiltersRef.current.has(filter)) return
    reconciledFiltersRef.current.add(filter)
    if (hasCachedPages) {
      void refetchHistory(JOIN_READ)
    }
  }, [connected, filter, hasCachedPages, onReopenRefresh, refetchHistory])

  return {
    query,
    problem,
    connected,
  }
}
