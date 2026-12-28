import { useQuery } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import type { RoadmapSnapshotsRepository } from "@/domain/roadmap/roadmap-snapshots-repository"
import { useAuth } from "@/features/auth/use-auth"

import type { RefetchRoadmap } from "../hooks/roadmap-queries"
import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"
import { comparisonOffers } from "./comparison-offers"

type Kept = Pick<RoadmapSnapshotMetadata, "id" | "revision">

/**
 * Reads the versions to offer beside `kept` while **Compare with…** is open (STY-286 S1).
 * Nothing is kept once it closes, so it never offers as public or latest a version that
 * has since been replaced: a read that fails or is refused offers none. The roadmap is
 * read again too, since a comparison says by it which version is public (S2).
 */
export function useComparisonOffers(
  roadmap: Roadmap,
  kept: Kept,
  refetchRoadmap: RefetchRoadmap,
):
  | ({ readonly status: "loaded" } & ReturnType<typeof comparisonOffers>)
  | { readonly status: "loading" | "failed" } {
  const tenantSlug = use(RoadmapScopeContext)
  const repository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId ?? null
  const { data, error } = useQuery({
    queryKey: snapshotKeysFor(personId, tenantSlug).offers(roadmap.id, kept.id),
    queryFn: async ({ signal }) => {
      if (!repository) {
        throw new Error(
          "useComparisonOffers ran without a snapshots repository",
        )
      }
      const offers = await readOffers(repository, roadmap, kept, signal)
      // After the lists, so that it is no older than they are.
      return offers && !(await refetchRoadmap()).isError ? offers : null
    },
    enabled:
      state.status === "connected" && repository !== null && personId !== null,
    gcTime: 0,
  })
  const problem = useRoadmapsProblem(error)
  if (problem !== null || data === null) return { status: "failed" }
  return data ? { status: "loaded", ...data } : { status: "loading" }
}

/** `null` where the roadmap's versions are refused. */
async function readOffers(
  repository: RoadmapSnapshotsRepository,
  roadmap: Roadmap,
  { id, revision }: Kept,
  signal: AbortSignal,
) {
  const [before, lastPublished, newest] = await Promise.all([
    repository.listSnapshots(roadmap, {
      beforeRevision: revision,
      limit: 1,
      signal,
    }),
    repository.listSnapshots(roadmap, { filter: "published", signal }),
    // One more than the version kept and the three it can be offered.
    repository.listSnapshots(roadmap, { limit: 5, signal }),
  ])
  if (
    before.status !== "loaded" ||
    lastPublished.status !== "loaded" ||
    newest.status !== "loaded"
  ) {
    return null
  }
  return comparisonOffers(id, {
    before: before.page.snapshots[0],
    lastPublished: lastPublished.page.snapshots,
    newest: newest.page.snapshots,
  })
}
