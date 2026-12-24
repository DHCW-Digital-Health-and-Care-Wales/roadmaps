import {
  CancelledError,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"

import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type { ListEntryUsage } from "@/domain/roadmap/tenant-lists-admin-repository"
import { AppError, toAppError } from "@/lib/errors"

import { roadmapListQueryOptions } from "../hooks/roadmap-queries"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import { namesEvery, usageImpact, type ChangeImpact } from "./change-impact"

export interface UsageImpactOptions {
  /** The key of the list the entry is in, as its page reads it. */
  listKey: QueryKey
  readUsage: (
    entryId: string,
    options: RepositoryReadOptions,
  ) => Promise<ListEntryUsage>
  /** Whether the panel is open: a read is given up as it closes. */
  open: boolean
}

/** What to do once a read of an entry's usage has answered, if the panel is still open. */
export interface UsageImpactHandlers {
  onRead: (impact: ChangeImpact) => void
  /** The entry is no longer listed; the list has been read again. */
  onGone: () => void
  onError: (error: AppError) => void
}

/** Read now, sent though the browser is offline, and never retried or sent again later. */
const NOW = { staleTime: 0, networkMode: "always", retry: false } as const

/**
 * Reads what a change to a shared list's entry affects, before it is confirmed (STY-248
 * D7): its usage as it is now, then, once, the roadmap list again when it doesn't name
 * every roadmap in it. It runs as a query, so an ended session is noticed as any read's is.
 * Closing the panel, or leaving the tenant's page, aborts it, and no handler is called.
 */
export function useUsageImpact({
  listKey,
  readUsage,
  open,
}: UsageImpactOptions) {
  const queryClient = useQueryClient()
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

  const read = async (
    entryId: string,
    { onRead, onGone, onError }: UsageImpactHandlers,
  ) => {
    const query = { queryKey: [...listKey, "usage", entryId], exact: true }
    const current = {
      abort: () => void queryClient.cancelQueries(query),
    }
    const answer = async (): Promise<() => void> => {
      try {
        const usage = await queryClient.query({
          queryKey: query.queryKey,
          queryFn: ({ signal }) => readUsage(entryId, { signal }),
          ...NOW,
        })
        if (currentRef.current !== current) return () => undefined
        const impact = usageImpact(usage, await roadmapsFor(usage))
        return () => {
          onRead(impact)
        }
      } catch (cause) {
        const error = failureOf(cause)
        if (error.kind === "not-found") {
          await queryClient.invalidateQueries({ queryKey: listKey })
          return onGone
        }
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

/** Why a read failed: nothing but the session's end cancels one still wanted. */
function failureOf(cause: unknown): AppError {
  return cause instanceof CancelledError
    ? new AppError("unauthenticated", { cause })
    : toAppError(cause)
}
