import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query"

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

/** The user's roadmaps. `refetch()` backs the Refresh and Retry buttons. */
export function useRoadmaps() {
  return useQuery(useRoadmapListOptions())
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

/** A confirmation must read now, never join an earlier read, retry or queue
 * a write for reconnection. A cancelled read can return the cached list even
 * with throwOnError, so require a successful update to this query. */
export function useImmediateRoadmapCheck(roadmapId: string): RefetchRoadmap {
  const client = useQueryClient()
  const list = useRoadmapListOptions()
  const { refetch } = useQuery({
    ...list,
    enabled: false,
    networkMode: "always",
    retry: false,
  })
  return async () => {
    if (!onlineManager.isOnline()) return { isError: true }
    const updates = () => client.getQueryState(list.queryKey)?.dataUpdateCount
    const before = updates()
    try {
      const { data } = await refetch({ throwOnError: true })
      if (!data || updates() === before || !onlineManager.isOnline())
        return { isError: true }
      return {
        isError: false,
        data: data.find((entry) => entry.id === roadmapId),
      }
    } catch (error) {
      return { isError: true, error }
    }
  }
}
