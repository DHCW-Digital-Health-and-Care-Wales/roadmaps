import { useQueryClient } from "@tanstack/react-query"
import { Link, useRouter } from "@tanstack/react-router"
import { LockKeyholeIcon, MapPinOffIcon } from "lucide-react"
import { use, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { useLinkedTarget } from "@/components/layout/linked-target"
import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Skeleton } from "@/components/ui/skeleton"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { ConnectButton } from "@/features/auth/components/connect-button"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { canonicalSnapshotUrl } from "../canonical-snapshot-url"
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
import { useUnconfirmedAbsence } from "../editing/linked-item"
import { useMovedMark } from "../editing/moved-mark"
import { groupPageItems, usePageItems } from "../editing/page-items"
import {
  applyRoadmapChanges,
  changedRoadmapFields,
  countChanges,
  hasChoiceChange,
} from "../editing/pending-changes"
import {
  usePendingChanges,
  useRoadmapChanges,
} from "../editing/pending-changes-context"
import { editAction } from "../editing/pending-changes-store"
import { RoadmapPublishing } from "../editing/roadmap-publishing"
import { useItemDialog } from "../editing/use-item-dialog"
import { usePublishedState } from "../editing/use-published-state"
import { useRoadmapEdit } from "../editing/use-roadmap-edit"
import { useRoadmapScratchSync } from "../editing/use-roadmap-scratch-sync"
import { useUnpublishRoadmap } from "../editing/use-unpublish-roadmap"
import { hasGroupedItems } from "../group-roadmap-items"
import { HistoryPanel } from "../history/history-panel"
import { useHistoryPanel } from "../history/use-history-panel"
import { invalidateTags, JOIN_READ } from "../hooks/roadmap-queries"
import { invalidateRoadmapSnapshots } from "../hooks/snapshot-queries"
import { useAddedRoadmapNotice } from "../hooks/use-added-roadmap"
import { useItemsView } from "../hooks/use-items-view"
import { useLeadsPanel } from "../hooks/use-leads-panel"
import { useOrganisations } from "../hooks/use-organisations"
import { useRoadmapItems } from "../hooks/use-roadmap-items"
import { useRoadmapLeads } from "../hooks/use-roadmap-leads"
import { useRoadmapLists } from "../hooks/use-roadmap-lists"
import { useRoadmap } from "../hooks/use-roadmaps"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { useAddressVisit } from "../navigation/address-visit"
import { tenantLinks, useWorkspaceLinks } from "../navigation/workspace-links"
import { useKeepInViewOnViewChange } from "../placement-navigation/use-keep-in-view"
import { usePlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { RoadmapScopeContext, useRoadmapKeys } from "../roadmap-scope"
import { RoadmapItemsArea } from "./roadmap-detail/roadmap-items-area"
import { useRoadmapPublicationControls } from "./roadmap-detail/use-roadmap-publication-controls"

export interface RoadmapDetailPageProps {
  roadmapId: string
  /** The item the address names, which the page goes to (API mode, STY-315). */
  itemId?: string | undefined
}

/**
 * `/roadmaps/$roadmapId`, or one of its items' addresses under it: the roadmap, found in
 * the cached or freshly loaded list, with its items. Handles not connected, loading,
 * failure and unknown ids, for the list and for the items.
 */
export function RoadmapDetailPage(props: RoadmapDetailPageProps) {
  const tenantSlug = use(RoadmapScopeContext)
  const { roadmapId, itemId } = props
  const itemVisit = useAddressVisit(itemId)
  return (
    <section>
      <RoadmapDetail
        // Each visit to an item's address looks for its roadmap again (STY-315).
        key={itemVisit && `${tenantSlug ?? ""}/${roadmapId}/${itemVisit}`}
        {...props}
        itemVisit={itemVisit}
      />
    </section>
  )
}

function RoadmapDetail({
  roadmapId,
  itemId,
  itemVisit,
}: RoadmapDetailPageProps & { itemVisit: string | undefined }) {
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
  const unconfirmed = useUnconfirmedAbsence({
    absent: itemId !== undefined && connected && roadmap === null && !removed,
    // Its own read: one already under way may have begun before the roadmap was added.
    readList: () => refetch(),
  })

  if (roadmap && !removed) {
    return (
      <RoadmapView
        // The view's state (dialog, outcome notice) is one roadmap's: another starts
        // afresh, as does one with the same id in another tenant (STY-142 S2), or another
        // visit to an item's address, which the page goes to (STY-315). Private edits are
        // held above it.
        key={`${tenantSlug ?? ""}/${roadmap.id}/${itemVisit ?? ""}`}
        roadmap={roadmap}
        itemId={itemId}
        itemVisit={itemVisit}
        listUpdatedAt={listUpdatedAt}
        listProblem={problem}
        listFetching={isFetching}
        refetchList={refetch}
      />
    )
  }

  // Missing from a list that is current, or found gone by a publish (even if the list
  // could not be read again after it): it really is gone.
  if ((roadmap === null && !problem && !unconfirmed) || removed) {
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
          <Link {...links.home} className={textLinkClasses}>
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
  itemId: string | undefined
  /** Which visit to the item's address this is (`useAddressVisit`). */
  itemVisit: string | undefined
  listUpdatedAt: number
  /** Why the list the roadmap came from may be out of date, if it may. */
  listProblem: AppError | null
  listFetching: boolean
  refetchList: ReturnType<typeof useRoadmap>["refetch"]
}

/**
 * A listed roadmap: its header block, with its actions, its facts and product details
 * and, once its items are shown, the placement navigation, which sticks as the page
 * scrolls (STY-052, STY-060, STY-065), a notice when it was just added
 * (STY-041 S5), then its items, each showing its pending English (STY-025). At the
 * foot of the screen, what publishing or unpublishing it came to (STY-035, STY-052 D21)
 * and its pending changes with Publish. The title stays whatever happens to the items.
 * It holds the page's one item dialog, which "Add an item" and each item's Edit open,
 * and its roadmap dialog, which the product details' Edit and Manage open. The items
 * show in the view last chosen on this device, chosen from a tablet's width by the
 * switch at the end of the first section's heading row, or by the header's once stuck, while
 * the items show under their headings, and a view chosen keeps the placement the page
 * was in at the top of the screen (STY-067 S3, S11). It holds the moved mark too, which
 * any move sets, the dialog's included (STY-071), and, at an item's address, goes to the
 * item and marks it, or says that the roadmap doesn't have it (STY-315). In API mode it opens
 * the history of an item or of the product details, and gives each item's address to share
 * (STY-316).
 */
function RoadmapView({
  roadmap,
  itemId,
  itemVisit,
  listUpdatedAt,
  listProblem,
  listFetching,
  refetchList,
}: RoadmapViewProps) {
  const { t } = useTranslation()
  const router = useRouter()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const tenantSlug = use(RoadmapScopeContext)
  const changes = useRoadmapChanges(roadmap.id)
  // The same queries the items area and the form read, for the page's Refresh.
  const items = useRoadmapItems(roadmap.id)
  const organisations = useOrganisations()
  const lists = useRoadmapLists(hasChoiceChange(changes))
  const leads = useRoadmapLeads(roadmap, listFetching)
  const shown = applyRoadmapChanges(roadmap, changes, lists.lists)
  const scratchSync = useRoadmapScratchSync({
    roadmap,
    listFetching,
    listError: listProblem !== null,
    items: items.data,
    itemsFetching: items.isFetching,
    itemsError: items.isError,
    refetchList,
    refetchItems: items.refetch,
  })
  const draftMode = scratchSync.controller !== null
  const pendingCount = countChanges(changes)
  const hasPrivateEdits = draftMode && pendingCount > 0
  const action = editAction(roadmap, draftMode)
  const pageItems = usePageItems(roadmap.id, items.data)
  const groups = groupPageItems(pageItems)
  const contentReady =
    items.data !== undefined && organisations.data !== undefined
  // As the items area shows its placements, each with a heading to jump to: once both
  // reads are in, with an item to show (`RoadmapItemsArea`, `RoadmapItems`).
  const placementsShown = contentReady && hasGroupedItems(groups)
  const fetching =
    listFetching ||
    items.isFetching ||
    organisations.isFetching ||
    leads.fetching ||
    scratchSync.refreshing

  const refresh = () => {
    // The lists, where any part of the page needs them, are read again too; in API mode,
    // `scratchSync.refresh()` awaits list + items and checks `GET …/scratch` (STY-186 D12),
    // and cached snapshot history reconciles under its own scope (STY-188 D14).
    void lists.refetch()
    void scratchSync.refresh()
    void organisations.refetch(JOIN_READ)
    void invalidateRoadmapSnapshots(
      queryClient,
      personId,
      tenantSlug,
      roadmap.id,
    )
    // Read again when a dialog next offers them (STY-253 D6).
    invalidateTags(queryClient, keys)
    leads.refetch(JOIN_READ)
  }

  const contentHistory = useHistoryPanel()
  const historySubject = contentHistory.subject
  /** The item whose history shows, as the page shows it now, while it is there. */
  const historyItem =
    historySubject?.kind === "item"
      ? pageItems.find(({ item }) => item.id === historySubject.id)
      : undefined
  const leadsPanel = useLeadsPanel(leads.canManageLeads)
  // Says the person unassigned themselves, until dismissed: on this page only, as the view
  // is keyed by its address (D7).
  const [left, setLeft] = useState<{ discarded: boolean } | null>(null)
  // EPC-028: Google Sheets-mode published-state toggle (retires with Sheets mode).
  const publishedState = usePublishedState(roadmap, items.data, {
    scratchPublishHeld: scratchSync.publishHeld,
  })
  const unpublishRoadmap = useUnpublishRoadmap(roadmap, refetchList)
  const navigation = usePlacementNavigation(groups, changes?.orders)
  const [itemsView, setItemsView] = useItemsView()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const chooseView = useKeepInViewOnViewChange(
    navigation,
    itemsView,
    setItemsView,
  )
  const headingRef = useRef<HTMLHeadingElement>(null)
  const addItemButtonRef = useRef<HTMLButtonElement>(null)
  const viewSwitchRef = useRef<HTMLDivElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const publicationControls = useRoadmapPublicationControls({
    roadmap,
    itemVisit,
    tenantSlug,
    draftMode,
    contentReady,
    sheetsPublishedState: publishedState,
    unpublishHeaderTrigger: unpublishRoadmap.headerTrigger,
    headingRef,
    saveButtonRef,
  })
  const roadmapEdit = useRoadmapEdit(roadmap, shown)
  const movedMark = useMovedMark({
    roadmapId: roadmap.id,
    items: items.data,
    readAt: items.dataUpdatedAt,
    pageItems,
    groups,
  })
  const linkedItem = useLinkedTarget({
    named: itemId !== undefined,
    key: pageItems.find(({ item }) => item.id === itemId)?.key,
    drawn: contentReady,
    connected: authState.status === "connected",
    readAfresh: scratchSync.refresh,
    readFailed: items.isError,
    returning: publicationControls.returning,
    // The moved mark takes its place.
    displaced: movedMark.mark !== null,
  })
  const itemDialog = useItemDialog({
    roadmap,
    items: items.data,
    organisations: organisations.data,
    pageItems,
    addItemButton: addItemButtonRef,
    action,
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
    leads.refetch(JOIN_READ)
  }

  return (
    <EditingHoldContext value={scratchSync.editingHold}>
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
          {linkedItem.missing && (
            <DismissibleNotice
              role="status"
              variant="info"
              Icon={MapPinOffIcon}
              onDismiss={linkedItem.dismissMissing}
              className="max-w-2xl"
            >
              <p>{t("roadmaps.items.linkedMissing")}</p>
            </DismissibleNotice>
          )}
          {left && (
            <LeftRoadmapNotice
              title={shown.title}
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
            title={shown.title}
            titleChanged={Boolean(changes?.roadmap.title)}
            heading={headingRef}
            publishedState={publicationControls.headerPublishedState}
            details={
              <EditableProductDetails
                roadmap={roadmap}
                shown={shown}
                onEdit={roadmapEdit.open}
                onOpenHistory={
                  tenantSlug === null ? undefined : contentHistory.open
                }
              />
            }
            access={<AssignedLeads roadmap={roadmap} leads={leads} />}
            hasPrivateEdits={hasPrivateEdits}
            publicationActions={publicationControls.publicationActions}
            history={publicationControls.history}
            reviewDraftMenuLink={publicationControls.reviewDraftMenuLink}
            assignedLeads={
              leads.canManageLeads
                ? { count: leads.leads?.length, onShow: showLeads }
                : undefined
            }
            onEditRoadmap={roadmapEdit.open}
            fetching={fetching}
            onRefresh={refresh}
            addItemButton={addItemButtonRef}
            canAddItem={itemDialog.canAdd}
            onAddItem={() => {
              itemDialog.add()
            }}
            navigation={placementsShown ? navigation : undefined}
            itemsView={itemsView}
            onChooseView={chooseView}
            pageViewSwitch={viewSwitchRef}
          />
          {/* Next in the page's order, where it stays on a short screen: elsewhere it
            pins to the foot (STY-052 S6). */}
          <RoadmapPublishing
            roadmap={roadmap}
            items={items.data}
            pageItems={pageItems}
            heading={headingRef}
            saveButtonRef={saveButtonRef}
            publishedState={publishedState}
            renderSavedReview={publicationControls.renderSavedReview}
            unpublishRoadmap={unpublishRoadmap}
            scratchSync={scratchSync}
            title={shown.title}
          />
          <RoadmapDialog {...roadmapEdit.dialog} />
          {leadsPanel.shown && tenantSlug !== null && (
            <AssignedLeadsPanel
              tenantSlug={tenantSlug}
              roadmap={roadmap}
              shown={shown}
              productLeadChanged={Boolean(changes?.roadmap.productLead)}
              pendingCount={pendingCount}
              leads={leads}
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
          {publicationControls.historyPanel.shown && tenantSlug !== null && (
            <SnapshotHistoryPanel
              tenantSlug={tenantSlug}
              roadmap={roadmap}
              roadmapTitle={shown.title}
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
          {historySubject && tenantSlug !== null && (
            <HistoryPanel
              tenantSlug={tenantSlug}
              roadmap={roadmap}
              roadmapUpdatedAt={listUpdatedAt}
              roadmapTitle={shown.title}
              subject={
                historySubject.kind === "item" && historyItem
                  ? { ...historySubject, title: historyItem.shown.title }
                  : historySubject
              }
              // The live page is no saved version, so none is marked as on it.
              shown={[]}
              privateEdits={
                draftMode &&
                (historySubject.kind === "item"
                  ? Boolean(historyItem?.entry ?? historyItem?.removal)
                  : changedRoadmapFields(changes).length > 0)
              }
              onClose={contentHistory.close}
              onNavigateAway={contentHistory.navigateAway}
              finalFocus={contentHistory.finalFocus}
            />
          )}
          {/* A write, so only for a member who may change the roadmap (STY-139). */}
          {roadmap.canEdit && <MatchListsAction roadmap={roadmap} />}
          {addedNotice.shown && (
            <AddedRoadmapNotice
              title={shown.title}
              onDismiss={addedNotice.dismiss}
            />
          )}
        </div>
        <RoadmapItemsArea
          roadmapId={roadmap.id}
          listFetching={listFetching}
          pageItems={pageItems}
          groups={groups}
          view={itemsView}
          canEdit={roadmap.canEdit}
          itemDialog={itemDialog}
          movedMark={movedMark}
          itemLink={linkedItem.link}
          savedItems={
            tenantSlug === null
              ? undefined
              : {
                  openHistory: contentHistory.open,
                  addressOf: (id) =>
                    canonicalSnapshotUrl(
                      router.buildLocation(
                        tenantLinks(tenantSlug).item(roadmap.id, id),
                      ).pathname,
                    ),
                }
          }
          action={action}
          onItemRemoved={focusAddItem}
          // While the items show under their headings, as the header's choice once stuck;
          // narrower, the header holds the switch's one button.
          viewSwitch={
            tablet && placementsShown ? (
              <div ref={viewSwitchRef}>
                <ItemsViewSwitch
                  view={itemsView}
                  onChoose={chooseView}
                  single={false}
                  size="sm"
                />
              </div>
            ) : undefined
          }
        />
      </div>
    </EditingHoldContext>
  )
}
