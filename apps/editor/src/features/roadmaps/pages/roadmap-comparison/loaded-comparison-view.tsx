import { ChevronsDownUpIcon, ChevronsUpDownIcon } from "lucide-react"
import {
  type ReactNode,
  type ReactElement,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react"
import { useTranslation } from "react-i18next"

import { focusPageTarget } from "@/components/layout/main-focus"
import { Button } from "@/components/ui/button"
import type { VersionComparison } from "@/domain/roadmap/compare-versions"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import { useLanguage } from "@/i18n"
import type { AppError } from "@/lib/errors"
import {
  TABLET_WIDTH,
  WIDER_THAN_A_PHONE,
  useMediaQuery,
} from "@/lib/use-media-query"

import { beforeAndAfterPage } from "../../comparison/before-and-after"
import { ChangeSteps } from "../../comparison/change-steps"
import { comparedVersions } from "../../comparison/compared-versions"
import { ComparisonBanner } from "../../comparison/comparison-banner"
import { CoverNote } from "../../comparison/cover-note"
import { markedUpPage } from "../../comparison/marked-up"
import { MarkedUpComparison } from "../../comparison/marked-up-comparison"
import { SameVersionsMessage } from "../../comparison/same-versions-message"
import { SideBySideComparison } from "../../comparison/side-by-side-comparison"
import { TurningCardsComparison } from "../../comparison/turning-cards-comparison"
import { useChangeJump } from "../../comparison/use-change-jump"
import { useComparisonView } from "../../comparison/use-comparison-view"
import {
  type SamePanels,
  useSamePanels,
} from "../../comparison/use-same-panels"
import { useTurnedCards } from "../../comparison/use-turned-cards"
import { FramedPaper } from "../../components/framed-paper"
import {
  ExpiredSessionAlert,
  RoadmapsErrorState,
} from "../../components/roadmaps-error-state"
import type { GatedRoadmap } from "../../components/saved-version-gate"
import { SegmentedSwitch } from "../../components/segmented-switch"
import { HistoryPanel } from "../../history/history-panel"
import { useHistoryPanel } from "../../history/use-history-panel"
import { JOIN_READ } from "../../hooks/roadmap-queries"
import type { useRoadmapSnapshot } from "../../hooks/use-roadmap-snapshot"

interface LoadedVersion {
  readonly snapshot: RoadmapSnapshotDetail
  readonly query: ReturnType<typeof useRoadmapSnapshot>
  /** Why the version as shown may be out of date, if it may. */
  readonly problem: AppError | null
}

export interface LoadedComparisonViewProps {
  readonly stop?: ReactNode
  readonly reviewSwitch?: ReactNode
  readonly publish?: ReactElement | false
  readonly notice?: ReactNode
  readonly comparison: VersionComparison
  readonly tenantSlug: string
  readonly roadmap: Roadmap
  readonly roadmapQuery: GatedRoadmap["roadmapQuery"]
  readonly listProblem: AppError | null
  readonly actions: ReactNode
  readonly versions: readonly [LoadedVersion, LoadedVersion]
}

/** Two saved versions compared, on a saved version's framed paper. */
export function LoadedComparisonView({
  tenantSlug,
  roadmap,
  roadmapQuery,
  listProblem,
  actions,
  stop,
  reviewSwitch,
  publish,
  notice,
  comparison,
  versions,
}: LoadedComparisonViewProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const wide = useMediaQuery(WIDER_THAN_A_PHONE)
  const tablet = useMediaQuery(TABLET_WIDTH)
  const bannerRef = useRef<HTMLDivElement>(null)
  const [one, other] = versions
  const contentRef = useRef<HTMLDivElement>(null)
  const { view, layout, choose } = useComparisonView(contentRef)
  const markedUp = markedUpPage(comparison, language)
  const beforeAndAfter = beforeAndAfterPage(comparison, markedUp)
  const { panelIds } = view === "marked-up" ? markedUp : beforeAndAfter
  const panels = useSamePanels(panelIds)
  const turned = useTurnedCards()
  const jump = useChangeJump(comparison.changes, layout)
  const history = useHistoryPanel()
  const newer = comparison.to.id === one.snapshot.id ? one : other
  const older = newer === one ? other : one
  const [from, to] = comparedVersions([older, newer], roadmapQuery, t)

  useEffect(() => {
    if (!bannerRef.current?.contains(document.activeElement))
      focusPageTarget(bannerRef.current, { preventScroll: true })
  }, [])

  const differs = comparison.lastUpdated === null
  const toggleHadFocusRef = useRef(false)
  const toggle = differs && panelIds.length > 0 && (
    <SameToggle panels={panels} hadFocusRef={toggleHadFocusRef} />
  )

  const shown = { from, to, panels, jump, onOpenHistory: history.open }

  return (
    <section className="flex flex-1 flex-col">
      <FramedPaper
        roadmapId={roadmap.id}
        label={t(
          reviewSwitch ? "roadmaps.review.title" : "roadmaps.comparison.title",
        )}
        bannerRef={bannerRef}
        copyLinkName={t("roadmaps.comparison.copyLinkName")}
        slimContent={[
          from.savedDay,
          to.savedDay,
          panels.allOpen,
          // The total is shorter than the count, whose own numbers change nothing.
          jump.at < 0,
          panelIds.length > 0,
        ].join(" ")}
        banner={(stuck) => (
          <ComparisonBanner
            title={newer.snapshot.roadmap.title}
            from={from}
            to={to}
            stuck={stuck}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {actions}
                {stop}
              </div>
            }
            reviewSwitch={reviewSwitch}
            publish={differs ? publish : null}
            toolbar={
              differs && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                  <SegmentedSwitch
                    label={t("roadmaps.comparison.view.label")}
                    choices={[
                      {
                        value: "marked-up",
                        label: t("roadmaps.comparison.view.marked-up"),
                      },
                      {
                        value: "before-and-after",
                        label: t("roadmaps.comparison.view.before-and-after"),
                      },
                    ]}
                    value={view}
                    onChoose={choose}
                    size="sm"
                  />
                  {tablet && toggle}
                  <ChangeSteps changes={comparison.changes} jump={jump} />
                </div>
              )
            }
          />
        )}
      >
        <div
          ref={contentRef}
          className="flex flex-col gap-5"
          {...jump.contentProps}
        >
          {notice}
          <RefreshProblems
            versions={[
              { ...older, savedTime: from.savedTime },
              { ...newer, savedTime: to.savedTime },
            ]}
            roadmapQuery={roadmapQuery}
            listProblem={listProblem}
          />
          {differs && (
            <CoverNote
              showRemovals={Boolean(reviewSwitch)}
              comparison={comparison}
              goTo={jump.goTo}
            />
          )}
          {differs && !wide && publish && <div>{publish}</div>}
          {!tablet && toggle}
          {!differs ? (
            <>
              <SameVersionsMessage lastUpdated={comparison.lastUpdated} />
              {publish && comparison.lastUpdated.kind === "same" && (
                <p>{t("roadmaps.review.identical")}</p>
              )}
              {publish && <div>{publish}</div>}
            </>
          ) : layout === "marked-up" ? (
            <MarkedUpComparison page={markedUp} {...shown} />
          ) : layout === "turning-cards" ? (
            <TurningCardsComparison
              page={markedUp}
              turned={turned}
              {...shown}
            />
          ) : (
            <SideBySideComparison
              page={beforeAndAfter}
              productDetails={markedUp.productDetails}
              {...shown}
            />
          )}
          {differs && comparison.changes.length > 1 && publish && (
            <div>{publish}</div>
          )}
        </div>
      </FramedPaper>
      {history.subject && (
        <HistoryPanel
          tenantSlug={tenantSlug}
          roadmap={roadmap}
          roadmapUpdatedAt={roadmapQuery.dataUpdatedAt}
          roadmapTitle={newer.snapshot.roadmap.title}
          subject={history.subject}
          shown={[
            { ...shownVersion(older), mark: "comparingFrom" },
            { ...shownVersion(newer), mark: "comparingTo" },
          ]}
          onClose={history.close}
          onNavigateAway={history.navigateAway}
          finalFocus={history.finalFocus}
        />
      )}
    </section>
  )
}

/** A version for the history panel to mark. */
const shownVersion = ({ snapshot, query }: LoadedVersion) => ({
  snapshot,
  readAt: query.dataUpdatedAt,
})

/**
 * Opens every panel of what is the same, or closes them all (STY-278 S5). It is drawn in
 * the header or under it, by the window's width, and focus on it goes with it (STY-290 S6).
 */
function SameToggle({
  panels,
  hadFocusRef,
}: {
  panels: SamePanels
  /** Whether the one drawn elsewhere had focus as it went. */
  hadFocusRef: RefObject<boolean>
}) {
  const { t } = useTranslation()
  const buttonRef = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const button = buttonRef.current
    if (hadFocusRef.current) button?.focus({ preventScroll: true })
    hadFocusRef.current = false
    return () => {
      hadFocusRef.current = document.activeElement === button
    }
  }, [hadFocusRef])
  const Icon = panels.allOpen ? ChevronsDownUpIcon : ChevronsUpDownIcon
  return (
    <Button
      ref={buttonRef}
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
export function RefreshProblems({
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
