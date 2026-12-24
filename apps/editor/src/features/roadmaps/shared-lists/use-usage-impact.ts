import {
  CancelledError,
  useQueryClient,
  type QueryFunction,
  type QueryKey,
} from "@tanstack/react-query"
import { use, useEffect, useRef, useState } from "react"

import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type { ListEntryUsage } from "@/domain/roadmap/tenant-lists-admin-repository"
import { AuthContext } from "@/features/auth/auth-context"
import { AppError, isAppError, toAppError } from "@/lib/errors"

import { roadmapListQueryOptions } from "../hooks/roadmap-queries"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import { namesEvery, usageImpact, type ChangeImpact } from "./change-impact"

/** The entry whose usage is read, and how. */
export interface UsageRequest<Key extends QueryKey> {
  entryId: string
  /** The query of the list the entry is in, as its page reads it. */
  list: {
    queryKey: Key
    queryFn?: QueryFunction<readonly { readonly id: string }[] | null, Key>
  }
  readUsage: (options: RepositoryReadOptions) => Promise<ListEntryUsage>
}

/** What to do once a read of an entry's usage has answered, if the panel is still open. */
export interface UsageImpactHandlers {
  onRead: (impact: ChangeImpact) => void
  /** The entry is no longer listed, by the list as read again. */
  onGone: () => void
  onError: (error: AppError) => void
}

/** Read now, sent though the browser is offline, and never retried or sent again later. */
const NOW = { staleTime: 0, networkMode: "always", retry: false } as const

/**
 * Reads what a change to a shared list's entry affects, before it is confirmed (STY-248
 * D7): its usage as it is now, then, once, the roadmap list again when it doesn't name
 * every roadmap in it. It runs as a query, so an ended session is noticed as any read's is.
 * As the panel closes (`open`), or its tenant's page goes, the usage read is aborted, and no
 * handler is called.
 */
export function useUsageImpact(open: boolean) {
  const queryClient = useQueryClient()
  const auth = use(AuthContext)
  const repository = useRoadmapRepository()
  const roadmapList = roadmapListQueryOptions(repository, useRoadmapKeys())
  const [reading, setReading] = useState(false)
  const currentRef = useRef<{ abort: () => void } | null>(null)

  useEffect(() => {
    if (!open) return
    return () => {
      currentRef.current?.abort()
      currentRef.current = null
      setReading(false)
    }
  }, [open])

  /** The roadmap list, read again unless the page's names every roadmap in `usage`. */
  const roadmapsFor = async (usage: ListEntryUsage) => {
    const listed = queryClient.getQueryData(roadmapList.queryKey) ?? []
    if (namesEvery(usage, listed)) return listed
    try {
      return await queryClient.query({ ...roadmapList, ...NOW })
    } catch {
      // Those still not named are counted, so the change can be confirmed all the same.
      return listed
    }
  }

  /** Why a read failed. Nothing but the session's end should cancel one still wanted. */
  const failureOf = (cause: unknown): AppError => {
    if (!(cause instanceof CancelledError)) return toAppError(cause)
    const connected = auth?.getSnapshot().status === "connected"
    return new AppError(connected ? "unknown" : "unauthenticated", { cause })
  }

  const read = async <Key extends QueryKey>(
    { entryId, list, readUsage }: UsageRequest<Key>,
    { onRead, onGone, onError }: UsageImpactHandlers,
  ) => {
    const query = {
      queryKey: [...list.queryKey, "usage", entryId],
      exact: true,
    }
    const current = {
      abort: () => void queryClient.cancelQueries(query),
    }

    /** The entry's usage, or `null` once the list, read again, has the entry no more. */
    const usageNow = async () => {
      try {
        return await queryClient.query({
          queryKey: query.queryKey,
          queryFn: ({ signal }) => readUsage({ signal }),
          ...NOW,
        })
      } catch (cause) {
        if (!isAppError(cause) || cause.kind !== "not-found") throw cause
        const answers = () =>
          queryClient.getQueryState(list.queryKey)?.dataUpdateCount
        const before = answers()
        const entries = await queryClient.query({ ...list, ...NOW })
        // One cancelled as the session ends comes back with what was cached before.
        if (answers() === before) throw new CancelledError()
        if (entries?.every(({ id }) => id !== entryId)) return null
        throw cause
      }
    }
    const answer = async (): Promise<() => void> => {
      try {
        const usage = await usageNow()
        if (usage === null) return onGone
        if (currentRef.current !== current) return () => undefined
        const impact = usageImpact(usage, await roadmapsFor(usage))
        return () => {
          onRead(impact)
        }
      } catch (cause) {
        const error = failureOf(cause)
        return () => {
          onError(error)
        }
      }
    }

    currentRef.current = current
    setReading(true)
    // With no earlier answer kept, a read cancelled as the session ends has none to give.
    queryClient.removeQueries(query)
    const settle = await answer()
    if (currentRef.current !== current) return
    currentRef.current = null
    setReading(false)
    settle()
  }

  return { reading, read }
}
