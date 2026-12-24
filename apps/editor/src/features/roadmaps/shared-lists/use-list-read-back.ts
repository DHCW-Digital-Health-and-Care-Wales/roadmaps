import { useQueryClient, type QueryKey } from "@tanstack/react-query"

/** The list as read again since a write began, or `null` when it wasn't. */
export type ListReadBack<Entry> = () => readonly Entry[] | null

/**
 * Starts a write to a shared list whose refusal is explained by the list as it is now
 * (STY-276). A write's own read-back has settled by the time its caller hears the answer
 * (`useListWriteOptions`), so nothing more is read; one that failed leaves the older list
 * cached, which can't say. `Entry` is what the query under `queryKey` holds.
 */
export function useListReadBack<Entry>(
  queryKey: QueryKey,
): () => ListReadBack<Entry> {
  const queryClient = useQueryClient()
  return () => {
    const since = Date.now()
    return () => {
      const state = queryClient.getQueryState<readonly Entry[] | null>(queryKey)
      return state?.status === "success" && state.dataUpdatedAt >= since
        ? (state.data ?? null)
        : null
    }
  }
}
