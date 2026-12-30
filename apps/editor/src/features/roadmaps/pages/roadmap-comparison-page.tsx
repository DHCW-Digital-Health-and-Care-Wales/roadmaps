import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import type { AppError } from "@/lib/errors"
import { cn } from "@/lib/utils"

import { CompareWith, type CompareWithProps } from "../comparison/compare-with"
import {
  type GatedRoadmap,
  SavedVersionGate,
  SavedVersionLoading,
} from "../components/saved-version-gate"
import { JOIN_READ } from "../hooks/roadmap-queries"
import { useRoadmapSnapshot } from "../hooks/use-roadmap-snapshot"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import {
  comparisonLinks,
  type ComparisonStart,
} from "../navigation/workspace-links"
import {
  ComparisonFailure,
  type VersionOutcome,
} from "./roadmap-comparison/comparison-failure"
import { ComparedPair } from "./roadmap-comparison/compared-pair"

export interface RoadmapComparisonPageProps {
  roadmapId: string
  /** The version the comparison was started with, kept if the other is changed. */
  snapshotId: string
  otherSnapshotId: string
  startedFrom: ComparisonStart
}

/**
 * A shareable comparison of two saved versions of a roadmap, started from its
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

  const links = comparisonLinks(tenantSlug, roadmap.id, snapshotId, startedFrom)
  const compareWith: CompareWithProps | null =
    outcome.status === "loaded"
      ? {
          tenantSlug,
          roadmap,
          roadmapUpdatedAt: roadmapQuery.dataUpdatedAt,
          refetchRoadmap: () => roadmapQuery.refetch(JOIN_READ),
          kept: outcome.snapshot,
          shownId: otherSnapshotId,
          ...links,
        }
      : null

  if (!compareWith || otherOutcome.status !== "loaded") {
    return (
      <ComparisonFailure
        tenantSlug={tenantSlug}
        roadmap={roadmap}
        roadmapQuery={roadmapQuery}
        listProblem={listProblem}
        actions={
          compareWith ? (
            <div>
              <CompareWith {...compareWith} />
            </div>
          ) : (
            <Link
              {...links.stop}
              // Its address starts this page's, which doesn't make it the current one.
              activeOptions={{ exact: true }}
              className={cn(
                actionLinkClasses,
                "text-link hover:text-link-hover",
              )}
            >
              {t("roadmaps.comparison.stop")}
            </Link>
          )
        }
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
    <ComparedPair
      startedFrom={startedFrom}
      key={`${tenantSlug}/${roadmap.id}/${snapshotId}/${otherSnapshotId}`}
      tenantSlug={tenantSlug}
      roadmap={roadmap}
      roadmapQuery={roadmapQuery}
      listProblem={listProblem}
      compareWith={compareWith}
      versions={[
        { snapshot: compareWith.kept, query, problem },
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
