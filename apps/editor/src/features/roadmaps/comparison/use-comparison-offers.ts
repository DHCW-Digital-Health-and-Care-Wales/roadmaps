import { useQuery } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import type { ListSnapshotsOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import { useAuth } from "@/features/auth/use-auth"

import {
  snapshotBeforeQueryOptions,
  snapshotKeysFor,
} from "../hooks/snapshot-queries"
import { useRoadmapSnapshots } from "../hooks/use-roadmap-snapshots"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"
import { comparisonOffers } from "./comparison-offers"

/**
 * Reads the versions to offer beside `kept` while **Compare with…** is open (STY-286 S1):
 * the first page of each list in Version history, which **Another version…** then opens
 * with, and the version before `kept`.
 */
export function useComparisonOffers(
  roadmap: Roadmap,
  kept: Pick<RoadmapSnapshotMetadata, "id" | "revision">,
):
  | ({ readonly status: "loaded" } & ReturnType<typeof comparisonOffers>)
  | { readonly status: "loading" | "failed" } {
  const all = useRoadmapSnapshots(roadmap, "all")
  const published = useRoadmapSnapshots(roadmap, "published")
  const before = useSnapshotBefore(roadmap, kept.revision)

  const allPage = all.query.data?.pages[0]
  const publishedPage = published.query.data?.pages[0]
  const newest = versionsOn(allPage)
  const lastPublished = versionsOn(publishedPage)
  const justBefore = versionsOn(before.outcome)
  if (newest && lastPublished && justBefore) {
    return {
      status: "loaded",
      ...comparisonOffers(kept.id, {
        before: justBefore[0],
        lastPublished,
        newest,
      }),
    }
  }
  const failed = [
    { outcome: allPage, problem: all.problem },
    { outcome: publishedPage, problem: published.problem },
    before,
  ].some(({ outcome, problem }) =>
    outcome ? outcome.status !== "loaded" : problem !== null,
  )
  return { status: failed ? "failed" : "loading" }
}

function useSnapshotBefore(roadmap: Roadmap, revision: number) {
  const tenantSlug = use(RoadmapScopeContext)
  const repository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId ?? null
  const { data, error } = useQuery({
    ...snapshotBeforeQueryOptions(
      repository,
      snapshotKeysFor(personId, tenantSlug),
      roadmap,
      revision,
    ),
    enabled:
      state.status === "connected" && repository !== null && personId !== null,
  })
  return { outcome: data, problem: useRoadmapsProblem(error) }
}

function versionsOn(
  outcome: ListSnapshotsOutcome | undefined,
): readonly RoadmapSnapshotMetadata[] | undefined {
  return outcome?.status === "loaded" ? outcome.page.snapshots : undefined
}
