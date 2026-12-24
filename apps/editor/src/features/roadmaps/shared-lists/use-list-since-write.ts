import {
  useQueryClient,
  type DataTag,
  type QueryKey,
} from "@tanstack/react-query"

/**
 * Explains a refused write to a shared list by the list as it is now (STY-276). Called as
 * the write starts, it gives a function that, once the write has answered, gives the list
 * as read again since, or `null` when it wasn't. It reads nothing itself: the write's own
 * read-back has settled by then (`useListWriteOptions`). One that failed leaves the older
 * list cached, which can't say.
 */
export function useListSinceWrite<Entry>({
  queryKey,
}: {
  /** The list's, as its page reads it. */
  queryKey: DataTag<QueryKey, readonly Entry[] | null, Error>
}): () => () => readonly Entry[] | null {
  const queryClient = useQueryClient()
  return () => {
    const stateNow = () =>
      queryClient.getQueryState<readonly Entry[] | null>(queryKey)
    const before = stateNow()?.dataUpdateCount ?? 0
    return () => {
      const state = stateNow()
      return state?.status === "success" && state.dataUpdateCount > before
        ? (state.data ?? null)
        : null
    }
  }
}
