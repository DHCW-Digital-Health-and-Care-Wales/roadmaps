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
    queryFn: ({ signal }) => {
      if (!repository) {
        throw new Error(
          "useComparisonOffers ran without a snapshots repository",
        )
      }
      return readOffers(repository, roadmap, kept, refetchRoadmap, signal)
    },
    enabled:
      state.status === "connected" && repository !== null && personId !== null,
    gcTime: 0,
  })
  const problem = useRoadmapsProblem(error)
  if (problem !== null || data === null) return { status: "failed" }
  return data ? { status: "loaded", ...data } : { status: "loading" }
}

/**
 * `null` where the roadmap's versions are refused, or the roadmap can't be read or says
 * otherwise than they do of which is public or latest, as when one is published meanwhile.
 */
async function readOffers(
  repository: RoadmapSnapshotsRepository,
  roadmap: Roadmap,
  { id, revision }: Kept,
  refetchRoadmap: RefetchRoadmap,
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
  const reads = {
    before: before.page.snapshots[0],
    lastPublished: lastPublished.page.snapshots,
    newest: newest.page.snapshots,
  }
  const { isError, data } = await refetchRoadmap()
  const status = data?.draftStatus
  const agreed =
    !isError &&
    status !== undefined &&
    status.latestSnapshotId ===
      reads.newest.find(({ isLatestDraft }) => isLatestDraft)?.id &&
    status.publication?.snapshotId ===
      reads.lastPublished.find(({ isPublished }) => isPublished)?.id
  return agreed ? comparisonOffers(id, reads) : null
}
