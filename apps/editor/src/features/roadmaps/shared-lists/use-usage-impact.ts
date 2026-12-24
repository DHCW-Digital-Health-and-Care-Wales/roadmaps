import {
  CancelledError,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query"
import { use, useEffect, useRef, useState } from "react"

import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type { ListEntryUsage } from "@/domain/roadmap/tenant-lists-admin-repository"
import { AuthContext } from "@/features/auth/auth-context"
import { AppError, toAppError } from "@/lib/errors"

import { roadmapListQueryOptions } from "../hooks/roadmap-queries"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import type { ChangeImpact } from "./change-impact"
import {
  namedImpact,
  READ_NOW,
  usageUnlessGone,
  type EntryListQuery,
} from "./usage-reads"

/** The entry whose usage is read, and how. */
export interface UsageRequest<Key extends QueryKey> {
  entryId: string
  /** The query of the list the entry is in, as its page reads it. */
  list: EntryListQuery<Key>
  readUsage: (options: RepositoryReadOptions) => Promise<ListEntryUsage>
}

/** What to do once a read of an entry's usage has answered, if the panel is still open. */
export interface UsageImpactHandlers {
  onRead: (impact: ChangeImpact) => void
  /** The entry is no longer listed, by the list as read again. */
  onGone: () => void
  onError: (error: AppError) => void
}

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

    const usageNow = () =>
      queryClient.query({
        queryKey: query.queryKey,
        queryFn: ({ signal }) => readUsage({ signal }),
        ...READ_NOW,
      })
    const answer = async (): Promise<() => void> => {
      try {
        const usage = await usageUnlessGone(
          queryClient,
          { entryId, list },
          usageNow,
        )
        if (usage === null) return onGone
        if (currentRef.current !== current) return () => undefined
        const impact = await namedImpact(queryClient, roadmapList, usage)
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
