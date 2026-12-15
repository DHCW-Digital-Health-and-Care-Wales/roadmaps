import { createQuery, useQueryClient } from "@tanstack/svelte-query"

import { toAppError } from "@/lib/errors"

import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import { useRoadmapKeys } from "../roadmap-scope.svelte.ts"
import { useEnabledWhileConnected } from "./enabled-while-connected.svelte.ts"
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
 * gone (`isRoadmapGone`), the list is read again so its page can say so.
 */
export function useRoadmapItems(roadmapId: string | (() => string)) {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const getId = typeof roadmapId === "function" ? roadmapId : () => roadmapId

  const options = useEnabledWhileConnected(() =>
    roadmapItemsQueryOptions(repository.current, keys.current, getId()),
  )
  const query = createQuery(options)

  // Not while a read is in flight: a cached failure from an earlier visit is about to be
  // replaced, and the list need not be read again for it.
  $effect(() => {
    const gone = isRoadmapGone(query.error) && !query.isFetching
    const errorUpdatedAt = query.errorUpdatedAt
    const listKey = keys.current.list()
    if (gone && Number.isFinite(errorUpdatedAt)) {
      // Each component using the hook asks; a read already under way answers them all.
      void queryClient.invalidateQueries(
        { queryKey: listKey },
        { cancelRefetch: false },
      )
    }
  })

  return query
}
