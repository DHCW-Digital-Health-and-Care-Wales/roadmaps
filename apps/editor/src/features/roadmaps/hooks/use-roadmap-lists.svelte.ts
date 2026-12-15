import { createQuery, useQueryClient } from "@tanstack/svelte-query"

import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import { useRoadmapKeys } from "../roadmap-scope.svelte.ts"
import { useCanReadRoadmaps } from "./enabled-while-connected.svelte.ts"
import type { RoadmapLists } from "./roadmap-lists-types"
import {
  categoryListQueryOptions,
  familyListQueryOptions,
  JOIN_READ,
} from "./roadmap-queries"

export type { RoadmapLists }

/** Whether each list is being read for the first time. */
export type RoadmapListsReading = Readonly<Record<keyof RoadmapLists, boolean>>

/**
 * The family and category lists, fetched while connected and only once `needed`, so a
 * roadmap's page spends no reads on them until a choice is made or shown: this is the
 * only gate on those reads (ADR-011). Refetching reads them again for every part of
 * the page that needs them now, and for none if none does.
 */
export function useRoadmapLists(needed: boolean | (() => boolean)) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const canRead = useCanReadRoadmaps()
  const getNeeded = typeof needed === "function" ? needed : () => needed

  const families = createQuery(() => ({
    ...familyListQueryOptions(repository.current, keys.current),
    enabled: canRead.current && getNeeded(),
  }))
  const categories = createQuery(() => ({
    ...categoryListQueryOptions(repository.current, keys.current),
    enabled: canRead.current && getNeeded(),
  }))

  const lists = $derived<RoadmapLists>({
    families: families.data,
    categories: categories.data,
  })
  const reading = $derived.by<RoadmapListsReading>(() => {
    const familiesData = families.data
    const categoriesData = categories.data
    return {
      families: families.isFetching && familiesData === undefined,
      categories: categories.isFetching && categoriesData === undefined,
    }
  })
  const refetch = () => {
    const currentKeys = keys.current
    return Promise.all([
      queryClient.invalidateQueries(
        { queryKey: currentKeys.families() },
        JOIN_READ,
      ),
      queryClient.invalidateQueries(
        { queryKey: currentKeys.categories() },
        JOIN_READ,
      ),
    ])
  }

  return {
    get lists(): RoadmapLists {
      return lists
    },
    get reading(): RoadmapListsReading {
      return reading
    },
    refetch,
  }
}
