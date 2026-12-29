import { type ReactElement, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { focusPageTarget } from "@/components/layout/main-focus"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  resolveSnapshotStatus,
  type RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { CompareWith } from "../../comparison/compare-with"
import { AssignedLeads } from "../../components/assigned-leads"
import { FramedPaperSnapshot } from "../../components/framed-paper-snapshot"
import { ItemsViewSwitch } from "../../components/items-view-switch"
import { ReadOnlyRoadmapItems } from "../../components/read-only-roadmap-items"
import { groupPageItems, pageItemsOf } from "../../editing/page-items"
import { PublishVersionDialog } from "../../editing/publish-version-dialog"
import { PublishVersionNotice } from "../../editing/publish-version-notice"
import { useSnapshotPublicationReview } from "../../editing/use-snapshot-publication-review"
import { formatSnapshotTime } from "../../format-snapshot-time"
import { hasGroupedItems } from "../../group-roadmap-items"
import { HistoryButton } from "../../history/history-button"
import { HistoryPanel } from "../../history/history-panel"
import { useHistoryPanel } from "../../history/use-history-panel"
import { JOIN_READ, type RefetchRoadmap } from "../../hooks/roadmap-queries"
import { useItemsView } from "../../hooks/use-items-view"
import { useRoadmapLeads } from "../../hooks/use-roadmap-leads"
import { comparisonLinks } from "../../navigation/workspace-links"
import { useKeepInViewOnViewChange } from "../../placement-navigation/use-keep-in-view"
import { usePlacementNavigation } from "../../placement-navigation/use-placement-navigation"

interface LoadedSnapshotViewProps {
  readonly tenantSlug: string
  readonly roadmap: Roadmap
  readonly snapshot: RoadmapSnapshotDetail
  readonly snapshotUpdatedAt: number
  readonly roadmapUpdatedAt: number
  readonly notice?: ReactElement | undefined
  readonly fetching: boolean
  readonly onRefresh: () => void
  readonly refetchRoadmap: RefetchRoadmap
  readonly onOpenHistory: (from: HTMLElement | null) => void
}

/**
 * Loaded read-only snapshot view inside `FramedPaperSnapshot`: manages arrival banner
 * focus (`STY-188` D11, `STY-229` S8), placement navigation, read-only item rendering,
 * assigned leads cue, and exact-version publication confirmation (`STY-218`).
 */
export function LoadedSnapshotView({
  tenantSlug,
  roadmap,
  snapshot,
  snapshotUpdatedAt,
  roadmapUpdatedAt,
  notice,
  fetching,
  onRefresh,
  refetchRoadmap,
  onOpenHistory,
}: LoadedSnapshotViewProps) {
  const { t } = useTranslation()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const bannerRef = useRef<HTMLDivElement>(null)
  const publishNoticeRef = useRef<HTMLDivElement>(null)
  const leads = useRoadmapLeads(roadmap, fetching)
  const [itemsView, setItemsView] = useItemsView()
  const history = useHistoryPanel()
  const [refreshCount, setRefreshCount] = useState(0)

  // Pure read-only items from the snapshot: zero pending draft changes or orders.
  const pageItems = pageItemsOf(
    snapshot.items,
    undefined,
    (position) => snapshot.items[position]?.id ?? undefined,
  )
  const groups = groupPageItems(pageItems)
  const navigation = usePlacementNavigation(groups, undefined)
  const placementsShown = hasGroupedItems(groups)
  const chooseView = useKeepInViewOnViewChange(
    navigation,
    itemsView,
    setItemsView,
  )

  // Move keyboard focus to the version banner on arrival (`STY-188` D11, `STY-229` S8).
  useEffect(() => {
    focusPageTarget(bannerRef.current, { preventScroll: true })
  }, [snapshot.id])

  const status = resolveSnapshotStatus(snapshot, {
    currentDraftStatus: roadmap.draftStatus,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
  })
  const savedTime = formatSnapshotTime(snapshot.createdAt, t)
  const publicationReview = useSnapshotPublicationReview({
    roadmap,
    snapshot,
    refreshCount,
    status,
    refetchRoadmap,
  })

  const refresh = () => {
    setRefreshCount((count) => count + 1)
    onRefresh()
    leads.refetch(JOIN_READ)
  }

  const combinedNotice =
    notice !== undefined || publicationReview.notice !== null ? (
      <div className="flex flex-col gap-3">
        {notice}
        {publicationReview.notice !== null && (
          <PublishVersionNotice
            ref={publishNoticeRef}
            roadmapId={roadmap.id}
            savedTime={savedTime}
            notice={publicationReview.notice}
            onChooseAnother={onOpenHistory}
            onDismiss={publicationReview.dismissNotice}
          />
        )}
      </div>
    ) : undefined

  return (
    <>
      <FramedPaperSnapshot
        roadmapId={roadmap.id}
        snapshot={snapshot}
        status={status}
        bannerRef={bannerRef}
        productDetailsHistory={
          <HistoryButton subject={{ kind: "product" }} onOpen={history.open} />
        }
        access={<AssignedLeads roadmap={roadmap} leads={leads} />}
        notice={combinedNotice}
        fetching={fetching}
        onRefresh={refresh}
        onOpenHistory={onOpenHistory}
        compareWith={
          <CompareWith
            tenantSlug={tenantSlug}
            roadmap={roadmap}
            roadmapUpdatedAt={roadmapUpdatedAt}
            refetchRoadmap={refetchRoadmap}
            kept={snapshot}
            comparisonLinkTo={
              comparisonLinks(
                tenantSlug,
                roadmap.id,
                snapshot.id,
                "savedVersion",
              ).comparisonLinkTo
            }
          />
        }
        onPublishVersion={
          publicationReview.canOpen ? publicationReview.ask : undefined
        }
        publishingVersion={publicationReview.pending}
        navigation={placementsShown ? navigation : undefined}
        itemsView={itemsView}
        onChooseView={chooseView}
      >
        <ReadOnlyRoadmapItems
          organisations={snapshot.organisations}
          groups={groups}
          view={itemsView}
          emptyTitle={t("roadmaps.snapshots.empty.title")}
          emptyDescription={t("roadmaps.snapshots.empty.description")}
          viewSwitch={
            tablet && placementsShown ? (
              <ItemsViewSwitch
                view={itemsView}
                onChoose={chooseView}
                single={false}
              />
            ) : undefined
          }
          onOpenHistory={history.open}
        />
      </FramedPaperSnapshot>
      {history.subject && (
        <HistoryPanel
          tenantSlug={tenantSlug}
          roadmap={roadmap}
          roadmapUpdatedAt={roadmapUpdatedAt}
          roadmapTitle={snapshot.roadmap.title}
          subject={history.subject}
          shown={[{ snapshot, readAt: snapshotUpdatedAt, mark: "viewing" }]}
          onClose={history.close}
          onNavigateAway={history.navigateAway}
          finalFocus={history.finalFocus}
        />
      )}
      <PublishVersionDialog
        roadmapId={roadmap.id}
        snapshot={snapshot}
        state={publicationReview}
        notice={() => publishNoticeRef.current}
        returnTo={() => bannerRef.current}
      />
    </>
  )
}
