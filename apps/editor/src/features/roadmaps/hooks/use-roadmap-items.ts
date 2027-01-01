import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import { toAppError } from "@/lib/errors"

import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import { useEnabledWhileConnected } from "./enabled-while-connected"
import { roadmapItemsQueryOptions } from "./roadmap-queries"

/**
 * Whether an items read failed because the roadmap has left the list since it was read
 * (D11): its page then says the roadmap is not found.
 */
export function isRoadmapGone(error: Error | null): boolean {
  return error !== null && toAppError(error).kind === "not-found"
}

/**
 * One roadmap's items, fetched only while connected, like the list. When the roadmap is
 * gone (`isRoadmapGone`), the list is read again so its page can say so. `afresh` reads
 * them again for this caller however lately they were read (`isFetchedAfterMount` then says
 * that it has), for a page that may be after an item saved since (STY-315).
 */
export function useRoadmapItems(roadmapId: string, { afresh = false } = {}) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const query = useQuery({
    ...useEnabledWhileConnected(
      roadmapItemsQueryOptions(repository, keys, roadmapId),
    ),
    ...(afresh && { staleTime: 0 }),
  })

  // Not while a read is in flight: a cached failure from an earlier visit is about to be
  // replaced, and the list need not be read again for it.
  const gone = isRoadmapGone(query.error) && !query.isFetching
  const { errorUpdatedAt } = query
  useEffect(() => {
    if (gone) {
      // Each component using the hook asks; a read already under way answers them all.
      void queryClient.invalidateQueries(
        { queryKey: keys.list() },
        { cancelRefetch: false },
      )
    }
  }, [gone, errorUpdatedAt, queryClient, keys])

  return query
}
