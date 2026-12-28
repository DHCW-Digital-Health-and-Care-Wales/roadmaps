import { ChevronsDownUpIcon, ChevronsUpDownIcon } from "lucide-react"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { focusPageTarget } from "@/components/layout/main-focus"
import { Button } from "@/components/ui/button"
import { compareVersions } from "@/domain/roadmap/compare-versions"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import { useLanguage } from "@/i18n"
import type { AppError } from "@/lib/errors"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { comparedVersions } from "../../comparison/compared-versions"
import { ComparisonBanner } from "../../comparison/comparison-banner"
import { markedUpPage } from "../../comparison/marked-up"
import { MarkedUpComparison } from "../../comparison/marked-up-comparison"
import { SameVersionsMessage } from "../../comparison/same-versions-message"
import {
  type SamePanels,
  useSamePanels,
} from "../../comparison/use-same-panels"
import { FramedPaper } from "../../components/framed-paper"
import {
  ExpiredSessionAlert,
  RoadmapsErrorState,
} from "../../components/roadmaps-error-state"
import { JOIN_READ } from "../../hooks/roadmap-queries"
import type { useRoadmapSnapshot } from "../../hooks/use-roadmap-snapshot"
import type { GatedRoadmap } from "../../components/saved-version-gate"

interface LoadedVersion {
  readonly snapshot: RoadmapSnapshotDetail
  readonly query: ReturnType<typeof useRoadmapSnapshot>
  /** Why the version as shown may be out of date, if it may. */
  readonly problem: AppError | null
}

interface LoadedComparisonViewProps {
  readonly roadmap: Roadmap
  readonly roadmapQuery: GatedRoadmap["roadmapQuery"]
  readonly listProblem: AppError | null
  readonly versions: readonly [LoadedVersion, LoadedVersion]
}

/** Two saved versions compared, on a saved version's framed paper. */
export function LoadedComparisonView({
  roadmap,
  roadmapQuery,
  listProblem,
  versions,
}: LoadedComparisonViewProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const bannerRef = useRef<HTMLDivElement>(null)
  const [one, other] = versions
  const comparison = compareVersions(
    { snapshot: one.snapshot, readAt: one.query.dataUpdatedAt },
    { snapshot: other.snapshot, readAt: other.query.dataUpdatedAt },
  )
  const page = markedUpPage(comparison, language)
  const panels = useSamePanels(page.panelIds)
  const newer = comparison.to.id === one.snapshot.id ? one : other
  const older = newer === one ? other : one
  const [from, to] = comparedVersions([older, newer], roadmapQuery, t)

  useEffect(() => {
    focusPageTarget(bannerRef.current, { preventScroll: true })
  }, [])

  const toggle = comparison.lastUpdated === null &&
    page.panelIds.length > 0 && <SameToggle panels={panels} />

  return (
    <section className="flex flex-1 flex-col">
      <FramedPaper
        roadmapId={roadmap.id}
        label={t("roadmaps.comparison.title")}
        bannerRef={bannerRef}
        copyLinkName={t("roadmaps.comparison.copyLinkName")}
        banner={(stuck) => (
          <ComparisonBanner
            roadmapId={roadmap.id}
            title={newer.snapshot.roadmap.title}
            from={from}
            to={to}
            stuck={stuck}
            toolbar={tablet && toggle}
          />
        )}
      >
        <div className="flex flex-col gap-5">
          <RefreshProblems
            versions={[
              { ...older, savedTime: from.savedTime },
              { ...newer, savedTime: to.savedTime },
            ]}
            roadmapQuery={roadmapQuery}
            listProblem={listProblem}
          />
          {!tablet && toggle}
          {comparison.lastUpdated === null ? (
            <MarkedUpComparison
              page={page}
              from={from}
              to={to}
              panels={panels}
            />
          ) : (
            <SameVersionsMessage lastUpdated={comparison.lastUpdated} />
          )}
        </div>
      </FramedPaper>
    </section>
  )
}

/** Opens every panel of what is the same, or closes them all (STY-278 S5). */
function SameToggle({ panels }: { panels: SamePanels }) {
  const { t } = useTranslation()
  const Icon = panels.allOpen ? ChevronsDownUpIcon : ChevronsUpDownIcon
  return (
    <Button
      variant="secondary"
      size="sm"
      className="w-fit"
      onClick={panels.toggleAll}
    >
      <Icon data-icon="inline-start" aria-hidden="true" />
      {t(
        panels.allOpen
          ? "roadmaps.comparison.hideSame"
          : "roadmaps.comparison.showSame",
      )}
    </Button>
  )
}

/** Why the comparison may be out of date, naming the version that couldn't be refreshed. */
function RefreshProblems({
  versions,
  roadmapQuery,
  listProblem,
}: Pick<LoadedComparisonViewProps, "roadmapQuery" | "listProblem"> & {
  /** Each with its time as the banner gives it. */
  versions: readonly (LoadedVersion & { readonly savedTime: string })[]
}) {
  const { t } = useTranslation()
  const retryRoadmap = () => {
    void roadmapQuery.refetch(JOIN_READ)
  }
  // One session reads them all, so its end is said once.
  const expired = [listProblem, ...versions.map(({ problem }) => problem)].some(
    (problem) => problem?.kind === "unauthenticated",
  )
  if (expired) {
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
