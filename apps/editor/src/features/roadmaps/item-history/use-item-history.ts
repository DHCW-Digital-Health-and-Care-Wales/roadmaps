import { useInfiniteQuery } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useAuth } from "@/features/auth/use-auth"
import { useSessionCheck } from "@/features/auth/use-session-check"

import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"

/**
 * Reads the saves that changed an item, keeping the pages already loaded while the session
 * is expired. Each opening reads them afresh, and nothing is kept once the panel closes. A
 * refused read checks the session, as `useRoadmapSnapshots` does.
 */
export function useItemHistory(
  roadmap: Pick<Roadmap, "id" | "itemsLocation">,
  itemId: string,
) {
  const tenantSlug = use(RoadmapScopeContext)
  const repository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId ?? null
  const connected = state.status === "connected"
  const query = useInfiniteQuery({
    queryKey: snapshotKeysFor(personId, tenantSlug).itemHistory(
      roadmap.id,
      itemId,
    ),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!repository) {
        throw new Error("useItemHistory ran without a snapshots repository")
      }
      return repository.listItemHistory(roadmap, itemId, {
        beforeRevision: pageParam,
        signal,
      })
    },
    getNextPageParam: (lastPage) =>
      lastPage.status === "loaded"
        ? (lastPage.page.nextBeforeRevision ?? undefined)
        : undefined,
    gcTime: 0,
    enabled: connected && repository !== null && personId !== null,
  })
  const problem = useRoadmapsProblem(query.error)
  const notFound =
    query.data?.pages.some(({ status }) => status === "not-found") ?? false
  useSessionCheck(connected && notFound, query.dataUpdatedAt, 0)
  return { query, problem, connected }
}
