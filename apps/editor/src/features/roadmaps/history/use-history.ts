import { useInfiniteQuery } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { ListHistoryOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import { useAuth } from "@/features/auth/use-auth"
import { useSessionCheck } from "@/features/auth/use-session-check"

import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"

/** What to read the history of: an item's title is for its heading alone. */
type HistoryOf =
  { readonly kind: "item"; readonly id: string } | { readonly kind: "product" }

/**
 * Reads the saves that changed an item or the product details, keeping the pages already
 * loaded while the session is expired. Nothing is kept once what shows them closes, so each
 * opening reads them afresh, or has what a removed item's notice has just read (STY-319). A
 * refused read checks the session, as `useRoadmapSnapshots` does.
 */
export function useHistory(
  roadmap: Pick<Roadmap, "id" | "itemsLocation">,
  subject: HistoryOf,
) {
  const tenantSlug = use(RoadmapScopeContext)
  const repository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId ?? null
  const connected = state.status === "connected"
  const keys = snapshotKeysFor(personId, tenantSlug)
  const query = useInfiniteQuery({
    queryKey:
      subject.kind === "item"
        ? keys.itemHistory(roadmap.id, subject.id)
        : keys.productHistory(roadmap.id),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }): Promise<ListHistoryOutcome> => {
      if (!repository) {
        throw new Error("useHistory ran without a snapshots repository")
      }
      const options = { beforeRevision: pageParam, signal }
      return subject.kind === "item"
        ? repository.listItemHistory(roadmap, subject.id, options)
        : repository.listProductDetailsHistory(roadmap, options)
    },
    getNextPageParam: (lastPage) =>
      lastPage.status === "loaded"
        ? (lastPage.page.nextBeforeRevision ?? undefined)
        : undefined,
    gcTime: 0,
    // Each read gives pages of its own, which is how `useSavedRemoval` tells one from another.
    structuralSharing: false,
    enabled: connected && repository !== null && personId !== null,
  })
  const problem = useRoadmapsProblem(query.error)
  const notFound =
    query.data?.pages.some(({ status }) => status === "not-found") ?? false
  useSessionCheck(connected && notFound, query.dataUpdatedAt, 0)
  return { query, problem, notFound, connected }
}
