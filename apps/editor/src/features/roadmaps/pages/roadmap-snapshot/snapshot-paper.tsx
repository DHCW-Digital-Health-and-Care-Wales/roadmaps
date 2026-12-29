import { type ReactElement, type ReactNode, type RefObject } from "react"
import { useTranslation } from "react-i18next"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  resolveSnapshotStatus,
  type RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { AssignedLeads } from "../../components/assigned-leads"
import { FramedPaperSnapshot } from "../../components/framed-paper-snapshot"
import { ItemsViewSwitch } from "../../components/items-view-switch"
import { ReadOnlyRoadmapItems } from "../../components/read-only-roadmap-items"
import { groupPageItems, pageItemsOf } from "../../editing/page-items"
import { hasGroupedItems } from "../../group-roadmap-items"
import { HistoryButton } from "../../history/history-button"
import { HistoryPanel } from "../../history/history-panel"
import { useHistoryPanel } from "../../history/use-history-panel"
import { JOIN_READ } from "../../hooks/roadmap-queries"
import { useItemsView } from "../../hooks/use-items-view"
import { useRoadmapLeads } from "../../hooks/use-roadmap-leads"
import { useKeepInViewOnViewChange } from "../../placement-navigation/use-keep-in-view"
import { usePlacementNavigation } from "../../placement-navigation/use-placement-navigation"

export interface SnapshotContentProps {
  readonly tenantSlug: string
  readonly roadmap: Roadmap
  readonly snapshot: RoadmapSnapshotDetail
  readonly snapshotUpdatedAt: number
  readonly roadmapUpdatedAt: number
  readonly notice?: ReactElement | undefined
  readonly fetching: boolean
  readonly onRefresh: () => void
}

/** Ordered, saved content shared by individual versions and the review's full views. */
export function SnapshotPaper({
  tenantSlug,
  roadmap,
  snapshot,
  snapshotUpdatedAt,
  roadmapUpdatedAt,
  notice,
  fetching,
  onRefresh,
  onOpenHistory,
  bannerRef,
  actions,
  reviewing,
  reviewSwitch,
  copyPath,
  children,
}: SnapshotContentProps & {
  bannerRef: RefObject<HTMLDivElement | null>
  onOpenHistory?: (from: HTMLElement | null) => void
  actions: ReactNode
  reviewing?: boolean
  reviewSwitch?: ReactNode
  copyPath?: string
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const leads = useRoadmapLeads(roadmap, fetching)
  const [itemsView, setItemsView] = useItemsView()
  const history = useHistoryPanel()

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

  const status = resolveSnapshotStatus(snapshot, {
    currentDraftStatus: roadmap.draftStatus,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
  })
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
        notice={notice}
        fetching={fetching}
        onRefresh={() => {
          onRefresh()
          leads.refetch(JOIN_READ)
        }}
        onOpenHistory={onOpenHistory}
        actions={actions}
        reviewing={reviewing}
        reviewSwitch={reviewSwitch}
        copyPath={copyPath}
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
        {children}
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
    </>
  )
}
