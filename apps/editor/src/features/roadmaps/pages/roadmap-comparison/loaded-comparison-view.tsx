import { type ReactNode, type ReactElement, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { focusPageTarget } from "@/components/layout/main-focus"
import type { VersionComparison } from "@/domain/roadmap/compare-versions"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useLanguage } from "@/i18n"
import type { AppError } from "@/lib/errors"

import { beforeAndAfterPage } from "../../comparison/before-and-after"
import { comparedVersions } from "../../comparison/compared-versions"
import { ComparisonBanner } from "../../comparison/comparison-banner"
import { CoverNote } from "../../comparison/cover-note"
import { markedUpPage } from "../../comparison/marked-up"
import { MarkedUpComparison } from "../../comparison/marked-up-comparison"
import { ReadingBar } from "../../comparison/reading-bar"
import { SameVersionsMessage } from "../../comparison/same-versions-message"
import { SideBySideComparison } from "../../comparison/side-by-side-comparison"
import { TurningCardsComparison } from "../../comparison/turning-cards-comparison"
import { useChangeJump } from "../../comparison/use-change-jump"
import { useComparisonView } from "../../comparison/use-comparison-view"
import { useReadingBarRoom } from "../../comparison/use-reading-bar-room"
import { useSamePanels } from "../../comparison/use-same-panels"
import { useTurnedCards } from "../../comparison/use-turned-cards"
import { FramedPaper, type ReviewTabs } from "../../components/framed-paper"
import type { GatedRoadmap } from "../../components/saved-version-gate"
import { HistoryPanel } from "../../history/history-panel"
import { useHistoryPanel } from "../../history/use-history-panel"
import { RefreshProblems, type LoadedVersion } from "./refresh-problems"

export interface LoadedComparisonViewProps {
  /** On a verified review of the draft alone. */
  readonly tabs?: ReviewTabs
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
  tabs,
  publish,
  notice,
  comparison,
  versions,
}: LoadedComparisonViewProps) {
  const { t } = useTranslation()
  const reviewing = tabs !== undefined
  const language = useLanguage()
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
  const hasSame = panelIds.length > 0
  const room = useReadingBarRoom(
    [differs, hasSame, comparison.changes.length].join(" "),
  )

  const shown = { from, to, panels, jump, onOpenHistory: history.open }

  return (
    <section className="flex flex-1 flex-col">
      <FramedPaper
        roadmapId={roadmap.id}
        label={t(
          reviewing ? "roadmaps.review.title" : "roadmaps.comparison.title",
        )}
        bannerRef={bannerRef}
        tabs={tabs}
        copyLinkName={t("roadmaps.comparison.copyLinkName")}
        slimContent={[from.savedDay, to.savedDay, room.full].join(" ")}
        banner={(stuck) => (
          <ComparisonBanner
            title={newer.snapshot.roadmap.title}
            from={from}
            to={to}
            stuck={stuck}
            actions={
              <>
                {differs && publish}
                {actions}
              </>
            }
            reviewing={reviewing}
            toolbar={
              differs && (
                <ReadingBar
                  sizeRef={room.sizeRef}
                  full={room.full}
                  view={view}
                  onChooseView={choose}
                  same={hasSame ? panels : null}
                  changes={comparison.changes}
                  jump={jump}
                />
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
              showRemovals={reviewing}
              comparison={comparison}
              goTo={jump.goTo}
            />
          )}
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
          {differs && publish && <div>{publish}</div>}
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
