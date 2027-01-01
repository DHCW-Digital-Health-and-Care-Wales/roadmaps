import {
  onlineManager,
  useQuery,
  useQueryClient,
  type QueryCache,
  type QueryKey,
} from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"

import { useRoadmapRepository } from "../roadmap-repository-context"
import { useEnabledWhileConnected } from "./enabled-while-connected"
import { roadmapListQueryOptions, type RefetchRoadmap } from "./roadmap-queries"
import { useRoadmapKeys } from "../roadmap-scope"

/** The list query's options, fetching only while connected. */
function useRoadmapListOptions() {
  const keys = useRoadmapKeys()
  return useEnabledWhileConnected(
    roadmapListQueryOptions(useRoadmapRepository(), keys),
  )
}

/**
 * The user's roadmaps. `refetch()` backs the Refresh and Retry buttons. With
 * `refetchOnWindowFocus`, a list read more than a minute ago is read again as the reader
 * comes back to the tab.
 */
export function useRoadmaps({
  refetchOnWindowFocus = false,
}: { refetchOnWindowFocus?: boolean } = {}) {
  return useQuery({ ...useRoadmapListOptions(), refetchOnWindowFocus })
}

/**
 * One roadmap, derived from the list (ADR-002: no single-roadmap repository call yet).
 * `data` is `null` once the list has loaded without a roadmap with this id.
 */
export function useRoadmap(roadmapId: string) {
  const select = (roadmaps: Roadmap[]) =>
    roadmaps.find((roadmap) => roadmap.id === roadmapId) ?? null
  return useQuery({ ...useRoadmapListOptions(), select })
}

/**
 * Confirm against this exact request. TanStack refetch can resolve with a
 * restored cache entry or a replacement read after cancellation. Only accept
 * the original request's success, without a pause or retry. Keep the list's
 * normal retry policy for all readers, including post-write reconciliation.
 */
export function useImmediateRoadmapCheck(
  refetch: RefetchRoadmap,
): RefetchRoadmap {
  const cache = useQueryClient().getQueryCache()
  const keys = useRoadmapKeys()
  return () => checkRoadmap(cache, keys.list(), refetch)
}

async function checkRoadmap(
  cache: QueryCache,
  queryKey: QueryKey,
  refetch: RefetchRoadmap,
) {
  const query = cache.find({ queryKey })
  if (!query || !onlineManager.isOnline()) return { isError: true }
  const result = refetch()
  const request = query.promise
  const attempt = { interrupted: false, completed: false }
  const stopConnectivity = onlineManager.subscribe((online) => {
    if (!online) attempt.interrupted = true
  })
  const stop = cache.subscribe((event) => {
    if (event.type !== "updated" || event.query !== query) return
    const { action } = event
    if (action.type === "failed" || action.type === "pause")
      attempt.interrupted = true
    if (
      action.type === "success" &&
      !action.manual &&
      query.promise === request
    )
      attempt.completed = true
  })
  try {
    const read = await result
    if (read.isError) return read
    return attempt.completed && !attempt.interrupted && onlineManager.isOnline()
      ? read
      : { isError: true }
  } finally {
    stop()
    stopConnectivity()
  }
}
