import type { RefetchOptions } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { LockKeyholeIcon, MapPinOffIcon } from "lucide-react"
import { use, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { ConnectButton } from "@/features/auth/components/connect-button"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { AddedRoadmapNotice } from "../components/added-roadmap-notice"
import { AssignedLeads } from "../components/assigned-leads"
import { AssignedLeadsPanel } from "../components/assigned-leads-panel"
import { ItemsViewSwitch } from "../components/items-view-switch"
import { LeftRoadmapNotice } from "../components/left-roadmap-notice"
import { MatchListsAction } from "../components/match-lists-action"
import { RoadmapHeader } from "../components/roadmap-header"
import { RoadmapsErrorState } from "../components/roadmaps-error-state"
import { SnapshotHistoryPanel } from "../components/snapshot-history-panel"
import { StatusPanel } from "../components/status-panel"
import { RoadmapDialog } from "../dialogs/roadmap-dialog"
import { EditableProductDetails } from "../editing/editable-product-details"
import { EditingHoldContext } from "../editing/editing-hold-context"
import { useMovedMark } from "../editing/moved-mark"
import { usePendingChanges } from "../editing/pending-changes-context"
import { RoadmapPublishing } from "../editing/roadmap-publishing"
import { useItemDialog } from "../editing/use-item-dialog"
import { usePublishSnapshot } from "../editing/use-publish-snapshot"
import { usePublishedState } from "../editing/use-published-state"
import { useRoadmapEdit } from "../editing/use-roadmap-edit"
import { useUnpublishRoadmap } from "../editing/use-unpublish-roadmap"
import { JOIN_READ, type RefetchRoadmap } from "../hooks/roadmap-queries"
import { useAddedRoadmapNotice } from "../hooks/use-added-roadmap"
import { useItemsView } from "../hooks/use-items-view"
import { useLeadsPanel } from "../hooks/use-leads-panel"
import { useRoadmap } from "../hooks/use-roadmaps"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import { useKeepInViewOnViewChange } from "../placement-navigation/use-keep-in-view"
import { usePlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { RoadmapScopeContext } from "../roadmap-scope"
import { RoadmapItemsArea } from "./roadmap-detail/roadmap-items-area"
import { useRoadmapPublicationControls } from "./roadmap-detail/use-roadmap-publication-controls"
import { useRoadmapViewState } from "./roadmap-detail/use-roadmap-view-state"

export interface RoadmapDetailPageProps {
  roadmapId: string
}

/**
 * `/roadmaps/$roadmapId`: the roadmap, found in the cached or freshly loaded list, with
 * its items. Handles not connected, loading, failure and unknown ids, for the list and
 * for the items.
 */
export function RoadmapDetailPage({ roadmapId }: RoadmapDetailPageProps) {
  return (
    <section>
      <RoadmapDetail roadmapId={roadmapId} />
    </section>
  )
}

function RoadmapDetail({ roadmapId }: RoadmapDetailPageProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const { mode, state } = useAuth()
  const tenantSlug = use(RoadmapScopeContext)
  const connected = state.status === "connected"
  const {
    data: roadmap,
    dataUpdatedAt: listUpdatedAt,
    error,
    isFetching,
    refetch,
  } = useRoadmap(roadmapId)
  const problem = useRoadmapsProblem(error)
  // Its pending changes went with it (STY-026 S6).
  const removed = usePendingChanges().removed.has(roadmapId)
  const retry = () => {
    void refetch()
  }

  if (roadmap && !removed) {
    return (
      <RoadmapView
        // The view's state (dialog, outcome notice) is one roadmap's: another starts
        // afresh, as does one with the same id in another tenant (STY-142 S2).
        key={`${tenantSlug ?? ""}/${roadmap.id}`}
        roadmap={roadmap}
        listUpdatedAt={listUpdatedAt}
        listProblem={problem}
        listFetching={isFetching}
        refetchList={refetch}
      />
    )
  }

  // Missing from a list that is current, or found gone by a publish (even if the list
  // could not be read again after it): it really is gone.
  if ((roadmap === null && !problem) || removed) {
    return (
      <StatusPanel
        icon={<MapPinOffIcon />}
        title={t("roadmaps.detail.notFoundTitle")}
        titleAs="h1"
        description={t(
          removed
            ? "roadmaps.detail.removedDescription"
            : "roadmaps.detail.notFoundDescription",
        )}
        action={
          <Link
            {...links.home}
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            {t("roadmaps.detail.back")}
          </Link>
        }
      />
    )
  }

  // Nothing loaded with a session yet (e.g. opened from a bookmark): ask to connect.
  if (roadmap === undefined && !connected) {
    return (
      <StatusPanel
        icon={<LockKeyholeIcon />}
        title={t("roadmaps.detail.title")}
        titleAs="h1"
        description={t(
          mode === "api"
            ? "roadmaps.detail.connectPromptApi"
            : "roadmaps.detail.connectPrompt",
        )}
        action={<ConnectButton />}
      />
    )
  }

  if (problem) {
    return (
      <RoadmapsErrorState
        variant="panel"
        titleAs="h1"
        error={problem}
        onRetry={retry}
        retrying={isFetching}
      />
    )
  }

  return (
    <div role="status">
      <span className="sr-only">{t("common.loading")}</span>
      <div aria-hidden="true" className="flex flex-col gap-3 pt-1.5">
        <Skeleton className="h-6 w-64 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
    </div>
  )
}

interface RoadmapViewProps {
  roadmap: Roadmap
  listUpdatedAt: number
  /** Why the list the roadmap came from may be out of date, if it may. */
  listProblem: AppError | null
  listFetching: boolean
  refetchList: (options?: RefetchOptions) => ReturnType<RefetchRoadmap>
}

/**
 * A listed roadmap: its header block, with its actions, its facts and product details
 * and, once its items are shown, the placement navigation, which sticks as the page
 * scrolls (STY-052, STY-060, STY-065), a notice when it was just added
 * (STY-041 S5), then its items, each showing its pending English (STY-025). At the
 * foot of the screen, what publishing or unpublishing it came to (STY-035, STY-052 D21)
 * and its pending changes with Publish. The title stays whatever happens to the items.
 * It holds the page's one item dialog, which "Add an item" and each item's Edit open,
 * and its roadmap dialog, which the product details' Edit and More open. The items
 * show in the view last chosen on this device, chosen from a tablet's width by the
 * switch at the end of the first section's heading row, or More's once stuck, while
 * the items show under their headings, and a view chosen keeps the placement the page
 * was in at the top of the screen (STY-067 S3, S11). It holds the moved mark too, which
 * any move sets, the dialog's included (STY-071).
 */
function RoadmapView({
  roadmap,
  listUpdatedAt,
  listProblem,
  listFetching,
  refetchList,
}: RoadmapViewProps) {
  const viewState = useRoadmapViewState({
    roadmap,
    listProblem,
    listFetching,
    refetchList,
  })
  const leadsPanel = useLeadsPanel(viewState.leads.canManageLeads)
  // Says the person unassigned themselves, until dismissed: this roadmap's page only, as
  // the view is keyed by tenant and roadmap (D7).
  const [left, setLeft] = useState<{ discarded: boolean } | null>(null)
  // EPC-028: Google Sheets-mode published-state toggle (retires with Sheets mode).
  const publishedState = usePublishedState(roadmap, viewState.items, {
    scratchPublishHeld: viewState.scratchSync.publishHeld,
  })
  const publishSnapshot = usePublishSnapshot(roadmap, viewState.items)
  const unpublishRoadmap = useUnpublishRoadmap(roadmap, refetchList)
  const navigation = usePlacementNavigation(
    viewState.groups,
    viewState.changes?.orders,
  )
  const [itemsView, setItemsView] = useItemsView()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const chooseView = useKeepInViewOnViewChange(
    navigation,
    itemsView,
    setItemsView,
  )
  const headingRef = useRef<HTMLHeadingElement>(null)
  const addItemButtonRef = useRef<HTMLButtonElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const publicationControls = useRoadmapPublicationControls({
    roadmap,
    tenantSlug: viewState.tenantSlug,
    draftMode: viewState.draftMode,
    contentReady: viewState.contentReady,
    sheetsPublishedState: publishedState,
    unpublishHeaderTrigger: unpublishRoadmap.headerTrigger,
    headingRef,
    saveButtonRef,
  })
  const roadmapEdit = useRoadmapEdit(roadmap, viewState.shown)
  const movedMark = useMovedMark({
    roadmapId: roadmap.id,
    items: viewState.items,
    readAt: viewState.itemsUpdatedAt,
    pageItems: viewState.pageItems,
    groups: viewState.groups,
  })
  const itemDialog = useItemDialog({
    roadmap,
    items: viewState.items,
    organisations: viewState.organisations,
    pageItems: viewState.pageItems,
    addItemButton: addItemButtonRef,
    action: viewState.action,
    onMoved: movedMark.moved,
  })
  // The page's own "Add an item" is always there, where a removed item's card is not.
  const focusAddItem = () => {
    addItemButtonRef.current?.focus()
  }
  const addedNotice = useAddedRoadmapNotice(roadmap)
  const retryList = () => {
    void refetchList()
  }
  const showLeads = (from: HTMLElement | null) => {
    leadsPanel.open(from)
    // Cached leads show meanwhile; a co-lead's latest change shows once read (D10).
    viewState.leads.refetch(JOIN_READ)
  }

  return (
    <EditingHoldContext value={viewState.scratchSync.editingHold}>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-6">
          {/* Shown from cache: say so when it may be out of date. */}
          {listProblem && (
            <RoadmapsErrorState
              variant="alert"
              error={listProblem}
              onRetry={retryList}
              retrying={listFetching}
            />
          )}
          {left && (
            <LeftRoadmapNotice
              title={viewState.shown.title}
              discarded={left.discarded}
              viewOnly={!roadmap.canEdit}
              onDismiss={() => {
                setLeft(null)
                headingRef.current?.focus()
              }}
            />
          )}
          <RoadmapHeader
            roadmap={roadmap}
            title={viewState.shown.title}
            titleChanged={Boolean(viewState.changes?.roadmap.title)}
            heading={headingRef}
            publishedState={publicationControls.headerPublishedState}
            details={
              <EditableProductDetails
                roadmap={roadmap}
                shown={viewState.shown}
                onEdit={roadmapEdit.open}
              />
            }
            access={<AssignedLeads roadmap={roadmap} leads={viewState.leads} />}
            hasPrivateEdits={viewState.hasPrivateEdits}
            publicationActions={publicationControls.publicationActions}
            historyAction={publicationControls.historyAction}
            publishLatestAction={publicationControls.publishLatestAction}
            publishRoadmapButton={publicationControls.publishRoadmapButtonRef}
            assignedLeads={
              viewState.leads.canManageLeads
                ? { count: viewState.leads.leads?.length, onShow: showLeads }
                : undefined
            }
            onEditRoadmap={roadmapEdit.open}
            fetching={viewState.fetching}
            onRefresh={viewState.refresh}
            addItemButton={addItemButtonRef}
            canAddItem={itemDialog.canAdd}
            onAddItem={() => {
              itemDialog.add()
            }}
            navigation={viewState.placementsShown ? navigation : undefined}
            itemsView={itemsView}
            onChooseView={chooseView}
          />
          {/* Next in the page's order, where it stays on a short screen: elsewhere it
            pins to the foot (STY-052 S6). */}
          <RoadmapPublishing
            roadmap={roadmap}
            items={viewState.items}
            pageItems={viewState.pageItems}
            heading={headingRef}
            saveButtonRef={saveButtonRef}
            publishedState={publishedState}
            publishSnapshot={publishSnapshot}
            unpublishRoadmap={unpublishRoadmap}
            scratchSync={viewState.scratchSync}
            title={viewState.shown.title}
          />
          <RoadmapDialog {...roadmapEdit.dialog} />
          {leadsPanel.shown && viewState.tenantSlug !== null && (
            <AssignedLeadsPanel
              tenantSlug={viewState.tenantSlug}
              roadmap={roadmap}
              shown={viewState.shown}
              productLeadChanged={Boolean(
                viewState.changes?.roadmap.productLead,
              )}
              pendingCount={viewState.pendingCount}
              leads={viewState.leads}
              onClose={leadsPanel.close}
              onEditDetails={() => {
                // The roadmap dialog takes focus, and returns it where the panel would.
                roadmapEdit.open(leadsPanel.handOff())
              }}
              onLeft={(discarded) => {
                // The notice saying so takes focus as it shows.
                leadsPanel.handOff()
                setLeft({ discarded })
              }}
              finalFocus={leadsPanel.finalFocus}
            />
          )}
          {publicationControls.historyPanel.shown &&
            viewState.tenantSlug !== null && (
              <SnapshotHistoryPanel
                tenantSlug={viewState.tenantSlug}
                roadmap={roadmap}
                roadmapTitle={viewState.shown.title}
                roadmapUpdatedAt={listUpdatedAt}
                filter={publicationControls.historyPanel.filter}
                onChangeFilter={publicationControls.historyPanel.setFilter}
                onSelectSnapshot={publicationControls.selectHistorySnapshot}
                onClose={publicationControls.historyPanel.close}
                onReopenRefresh={() => {
                  void refetchList(JOIN_READ)
                }}
                finalFocus={publicationControls.historyPanel.finalFocus}
              />
            )}
          {/* A write, so only for a member who may change the roadmap (STY-139). */}
          {roadmap.canEdit && <MatchListsAction roadmap={roadmap} />}
          {addedNotice.shown && (
            <AddedRoadmapNotice
              title={viewState.shown.title}
              onDismiss={addedNotice.dismiss}
            />
          )}
        </div>
        <RoadmapItemsArea
          roadmapId={roadmap.id}
          listFetching={listFetching}
          pageItems={viewState.pageItems}
          groups={viewState.groups}
          view={itemsView}
          canEdit={roadmap.canEdit}
          itemDialog={itemDialog}
          movedMark={movedMark}
          action={viewState.action}
          onItemRemoved={focusAddItem}
          // While the items show under their headings, as More's View group once stuck;
          // narrower, the header holds the switch's one button.
          viewSwitch={
            tablet && viewState.placementsShown ? (
              <ItemsViewSwitch
                view={itemsView}
                onChoose={chooseView}
                single={false}
                size="sm"
              />
            ) : undefined
          }
        />
      </div>
    </EditingHoldContext>
  )
}
