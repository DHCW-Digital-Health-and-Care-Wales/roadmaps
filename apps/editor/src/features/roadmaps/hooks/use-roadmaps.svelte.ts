import { createQuery } from "@tanstack/svelte-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"

import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import { useRoadmapKeys } from "../roadmap-scope.svelte.ts"
import {
  useCanReadRoadmaps,
  useEnabledWhileConnected,
} from "./enabled-while-connected.svelte.ts"
import { roadmapListQueryOptions } from "./roadmap-queries"

/** The user's roadmaps. `refetch()` backs the Refresh and Retry buttons. */
export function useRoadmaps() {
  const repository = useRoadmapRepository()
  const keys = useRoadmapKeys()
  const options = useEnabledWhileConnected(() =>
    roadmapListQueryOptions(repository.current, keys.current),
  )
  return createQuery(options)
}

/**
 * One roadmap, derived from the list (ADR-002: no single-roadmap repository call yet).
 * `data` is `null` once the list has loaded without a roadmap with this id.
 */
export function useRoadmap(roadmapId: string | (() => string)) {
  const repository = useRoadmapRepository()
  const keys = useRoadmapKeys()
  const canRead = useCanReadRoadmaps()
  const getId = typeof roadmapId === "function" ? roadmapId : () => roadmapId

  return createQuery(() => {
    const id = getId()
    return {
      ...roadmapListQueryOptions(repository.current, keys.current),
      enabled: canRead.current,
      select: (roadmaps: Roadmap[]) =>
        roadmaps.find((roadmap) => roadmap.id === id) ?? null,
    }
  })
}
