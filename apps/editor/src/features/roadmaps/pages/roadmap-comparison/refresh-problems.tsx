import { useTranslation } from "react-i18next"

import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import type { AppError } from "@/lib/errors"

import {
  ExpiredSessionAlert,
  RoadmapsErrorState,
} from "../../components/roadmaps-error-state"
import type { GatedRoadmap } from "../../components/saved-version-gate"
import { JOIN_READ } from "../../hooks/roadmap-queries"
import type { useRoadmapSnapshot } from "../../hooks/use-roadmap-snapshot"

export interface LoadedVersion {
  readonly snapshot: RoadmapSnapshotDetail
  readonly query: ReturnType<typeof useRoadmapSnapshot>
  /** Why the version as shown may be out of date, if it may. */
  readonly problem: AppError | null
}

/** Why the comparison may be out of date, naming the version that couldn't be refreshed. */
export function RefreshProblems({
  versions,
  roadmapQuery,
  listProblem,
}: Pick<GatedRoadmap, "roadmapQuery" | "listProblem"> & {
  /** Each with its time as the banner gives it. */
  versions: readonly (LoadedVersion & { readonly savedTime: string })[]
}) {
  const { t } = useTranslation()
  const retryRoadmap = () => {
    void roadmapQuery.refetch(JOIN_READ)
  }
  // One session reads them all, so its end is said once.
  if (listProblem?.kind === "unauthenticated") {
    return (
      <ExpiredSessionAlert>
        {t("roadmaps.comparison.expired")}
      </ExpiredSessionAlert>
    )
  }
  return (
    <>
      {versions.map(
        ({ savedTime, query, problem }, at) =>
          problem && (
            <RoadmapsErrorState
              // eslint-disable-next-line @eslint-react/no-array-index-key -- A link can name one version twice, so only the place is an identity.
              key={at}
              variant="alert"
              subject="snapshot"
              title={t("roadmaps.comparison.refreshFailed", {
                date: savedTime,
              })}
              error={problem}
              onRetry={() => {
                void query.refetch(JOIN_READ)
              }}
              retrying={query.isFetching}
            />
          ),
      )}
      {listProblem && (
        <RoadmapsErrorState
          variant="alert"
          error={listProblem}
          onRetry={retryRoadmap}
          retrying={roadmapQuery.isFetching}
        />
      )}
    </>
  )
}
