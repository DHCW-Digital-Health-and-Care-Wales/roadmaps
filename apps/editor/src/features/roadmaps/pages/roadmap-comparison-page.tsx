import { useTranslation } from "react-i18next"

import type { AppError } from "@/lib/errors"

import { ComparisonActions } from "../comparison/comparison-actions"
import {
  type GatedRoadmap,
  SavedVersionGate,
  SavedVersionLoading,
} from "../components/saved-version-gate"
import type { ComparisonStart } from "../navigation/workspace-links"
import { useRoadmapSnapshot } from "../hooks/use-roadmap-snapshot"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import {
  ComparisonFailure,
  type VersionOutcome,
} from "./roadmap-comparison/comparison-failure"
import { LoadedComparisonView } from "./roadmap-comparison/loaded-comparison-view"

export interface RoadmapComparisonPageProps {
  roadmapId: string
  /** The version the comparison was started with, kept if the other is changed. */
  snapshotId: string
  otherSnapshotId: string
  startedFrom: ComparisonStart
}

/**
 * A shareable, read-only comparison of two saved versions of a roadmap, started from its
 * shared draft at `/$tenantSlug/roadmaps/$roadmapId/compare/$snapshotId/$otherSnapshotId`
 * (STY-278), or from the saved version at `…/snapshots/$snapshotId/compare/$otherSnapshotId`
 * (STY-286). For every member who may read the roadmap's saved versions, by the same reads.
 */
export function RoadmapComparisonPage(props: RoadmapComparisonPageProps) {
  const { t } = useTranslation()
  return (
    <SavedVersionGate
      roadmapId={props.roadmapId}
      connectPrompt={t("roadmaps.comparison.connectPrompt")}
    >
      {(roadmap) => <ComparisonDetail {...props} {...roadmap} />}
    </SavedVersionGate>
  )
}

/** Rendered once the roadmap is neither unknown nor removed; it may still be loading. */
function ComparisonDetail({
  tenantSlug,
  snapshotId,
  otherSnapshotId,
  startedFrom,
  roadmapQuery,
  listProblem,
}: RoadmapComparisonPageProps & GatedRoadmap) {
  const { t } = useTranslation()
  const { data: roadmap } = roadmapQuery
  const query = useRoadmapSnapshot(roadmap ?? null, snapshotId)
  const otherQuery = useRoadmapSnapshot(roadmap ?? null, otherSnapshotId)
  const problem = useRoadmapsProblem(query.error)
  const otherProblem = useRoadmapsProblem(otherQuery.error)

  // A failed refresh leaves its cached outcome on screen.
  const outcome = outcomeOf(query.data, problem)
  const otherOutcome = outcomeOf(otherQuery.data, otherProblem)
  if (!roadmap || !outcome || !otherOutcome) {
    return <SavedVersionLoading label={t("roadmaps.comparison.loading")} />
  }

  const actions = (
    <ComparisonActions
      tenantSlug={tenantSlug}
      roadmap={roadmap}
      roadmapUpdatedAt={roadmapQuery.dataUpdatedAt}
      startedFrom={startedFrom}
      snapshotId={snapshotId}
      otherSnapshotId={otherSnapshotId}
      kept={outcome.status === "loaded" ? outcome.snapshot : undefined}
    />
  )

  if (outcome.status !== "loaded" || otherOutcome.status !== "loaded") {
    return (
      <ComparisonFailure
        tenantSlug={tenantSlug}
        roadmap={roadmap}
        roadmapQuery={roadmapQuery}
        listProblem={listProblem}
        actions={actions}
        versions={[
          { snapshotId, outcome, query },
          {
            snapshotId: otherSnapshotId,
            outcome: otherOutcome,
            query: otherQuery,
          },
        ]}
      />
    )
  }

  return (
    <LoadedComparisonView
      key={`${tenantSlug}/${roadmap.id}/${snapshotId}/${otherSnapshotId}`}
      roadmap={roadmap}
      roadmapQuery={roadmapQuery}
      listProblem={listProblem}
      actions={actions}
      versions={[
        { snapshot: outcome.snapshot, query, problem },
        {
          snapshot: otherOutcome.snapshot,
          query: otherQuery,
          problem: otherProblem,
        },
      ]}
    />
  )
}

function outcomeOf(
  data: Exclude<VersionOutcome, { status: "error" }> | undefined,
  problem: AppError | null,
): VersionOutcome | null {
  return data ?? (problem && { status: "error", error: problem })
}
