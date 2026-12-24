import {
  CancelledError,
  type QueryClient,
  type QueryFunction,
  type QueryKey,
} from "@tanstack/react-query"

import type { ListEntryUsage } from "@/domain/roadmap/tenant-lists-admin-repository"
import { isAppError } from "@/lib/errors"

import type { roadmapListQueryOptions } from "../hooks/roadmap-queries"
import { namesEvery, usageImpact, type ChangeImpact } from "./change-impact"

/** The query of a shared list, as its page reads it. */
export interface EntryListQuery<Key extends QueryKey> {
  queryKey: Key
  queryFn?: QueryFunction<readonly { readonly id: string }[] | null, Key>
}

/** Read now, sent though the browser is offline, and never retried or sent again later. */
export const READ_NOW = {
  staleTime: 0,
  networkMode: "always",
  retry: false,
} as const

/**
 * What `read` answers of an entry's usage, or `null` once it is not found and the list,
 * read again, has the entry no more. One still listed is a failure like any other.
 */
export async function usageUnlessGone<Key extends QueryKey>(
  queryClient: QueryClient,
  { entryId, list }: { entryId: string; list: EntryListQuery<Key> },
  read: () => Promise<ListEntryUsage>,
): Promise<ListEntryUsage | null> {
  try {
    return await read()
  } catch (cause) {
    if (!isAppError(cause) || cause.kind !== "not-found") throw cause
    const answers = () =>
      queryClient.getQueryState(list.queryKey)?.dataUpdateCount
    const before = answers()
    const entries = await queryClient.query({ ...list, ...READ_NOW })
    // One cancelled as the session ends comes back with what was cached before.
    if (answers() === before) throw new CancelledError()
    if (entries?.every(({ id }) => id !== entryId)) return null
    throw cause
  }
}

/**
 * What `usage` comes to, its roadmaps named from the page's list, read again, once, when
 * that doesn't name every one. Those still not named are counted.
 */
export async function namedImpact(
  queryClient: QueryClient,
  roadmapList: ReturnType<typeof roadmapListQueryOptions>,
  usage: ListEntryUsage,
): Promise<ChangeImpact> {
  const listed = queryClient.getQueryData(roadmapList.queryKey) ?? []
  if (namesEvery(usage, listed)) return usageImpact(usage, listed)
  const read = await queryClient
    .query({ ...roadmapList, ...READ_NOW })
    // Nothing but names is lost, so the change can be confirmed all the same.
    .catch(() => listed)
  return usageImpact(usage, read)
}
