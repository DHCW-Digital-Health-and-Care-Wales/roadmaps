import { type RefetchOptions, useQueryClient } from "@tanstack/react-query"
import { Link, useRouter } from "@tanstack/react-router"
import { LockKeyholeIcon, MapPinOffIcon } from "lucide-react"
import { use, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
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
import {
  RoadmapItems,
  type RoadmapItemsProps,
  RoadmapItemsSkeleton,
} from "../components/roadmap-items"
import { RoadmapsErrorState } from "../components/roadmaps-error-state"
import { SnapshotHistoryPanel } from "../components/snapshot-history-panel"
import { SnapshotsButton } from "../components/snapshots-button"
import { StatusPanel } from "../components/status-panel"
import { RoadmapDialog } from "../dialogs/roadmap-dialog"
import { EditableProductDetails } from "../editing/editable-product-details"
import { EditingHoldContext } from "../editing/editing-hold-context"
import { useMovedMark } from "../editing/moved-mark"
import { groupPageItems, usePageItems } from "../editing/page-items"
import {
  applyRoadmapChanges,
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
import { usePublishSnapshot } from "../editing/use-publish-snapshot"
import { usePublishedState } from "../editing/use-published-state"
import { useRoadmapEdit } from "../editing/use-roadmap-edit"
import { useRoadmapScratchSync } from "../editing/use-roadmap-scratch-sync"
import { useDraftSnapshotReturn } from "../editing/use-snapshot-return"
import { useUnpublishRoadmap } from "../editing/use-unpublish-roadmap"
import { hasGroupedItems } from "../group-roadmap-items"
import { JOIN_READ, type RefetchRoadmap } from "../hooks/roadmap-queries"
import { invalidateRoadmapSnapshots } from "../hooks/snapshot-queries"
import { useAddedRoadmapNotice } from "../hooks/use-added-roadmap"
import { useItemsView } from "../hooks/use-items-view"
import { useOrganisations } from "../hooks/use-organisations"
import { isRoadmapGone, useRoadmapItems } from "../hooks/use-roadmap-items"
import { useLeadsPanel } from "../hooks/use-leads-panel"
import { useRoadmapLeads } from "../hooks/use-roadmap-leads"
import { useRoadmapLists } from "../hooks/use-roadmap-lists"
import { useRoadmap } from "../hooks/use-roadmaps"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { useSnapshotHistoryPanel } from "../hooks/use-snapshot-history-panel"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"
import { useKeepInViewOnViewChange } from "../placement-navigation/use-keep-in-view"
import { usePlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { tenantLinks, useWorkspaceLinks } from "../navigation/workspace-links"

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
  const { t } = useTranslation()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const changes = useRoadmapChanges(roadmap.id)
  // The same queries the items area and the form read, for the page's Refresh.
  const items = useRoadmapItems(roadmap.id)
  const organisations = useOrganisations()
  const lists = useRoadmapLists(hasChoiceChange(changes))
  const tenantSlug = use(RoadmapScopeContext)
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const hasSnapshots = tenantSlug !== null && snapshotsRepository !== null
  const historyPanel = useSnapshotHistoryPanel(
    tenantSlug,
    roadmap.id,
    hasSnapshots,
  )
  const leads = useRoadmapLeads(roadmap, listFetching)
  const leadsPanel = useLeadsPanel(leads.canManageLeads)
  // Says the person unassigned themselves, until dismissed: this roadmap's page only, as
  // the view is keyed by tenant and roadmap (D7).
  const [left, setLeft] = useState<{ discarded: boolean } | null>(null)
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
  const publishedState = usePublishedState(roadmap, items.data, {
    scratchPublishHeld: scratchSync.publishHeld,
  })
  const publishSnapshot = usePublishSnapshot(roadmap, items.data)
  const unpublishRoadmap = useUnpublishRoadmap(roadmap, refetchList)
  const pageItems = usePageItems(roadmap.id, items.data)
  const groups = groupPageItems(pageItems)
  const navigation = usePlacementNavigation(groups, changes?.orders)
  const [itemsView, setItemsView] = useItemsView()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const chooseView = useKeepInViewOnViewChange(
    navigation,
    itemsView,
    setItemsView,
  )
  // As the items area shows its placements, each with a heading to jump to: once both
  // reads are in, with an item to show (`RoadmapItemsArea`, `RoadmapItems`).
  const placementsShown =
    items.data !== undefined &&
    organisations.data !== undefined &&
    hasGroupedItems(groups)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const addItemButtonRef = useRef<HTMLButtonElement>(null)
  const viewPublishedLinkRef = useRef<HTMLAnchorElement>(null)
  const publishRoadmapButtonRef = useRef<HTMLButtonElement>(null)
  const publishLatestLinkRef = useRef<HTMLAnchorElement>(null)
  const snapshotsButtonRef = useRef<HTMLButtonElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const {
    recordTriggerVisit,
    recordHistoryVisit,
    recordPublishRoadmapVisit,
    recordPublishLatestVisit,
  } = useDraftSnapshotReturn({
    tenantSlug,
    roadmapId: roadmap.id,
    contentReady: items.data !== undefined && organisations.data !== undefined,
    triggerRef: viewPublishedLinkRef,
    snapshotsTriggerRef: snapshotsButtonRef,
    publishRoadmapTriggerRef: publishRoadmapButtonRef,
    publishLatestTriggerRef: publishLatestLinkRef,
    saveTriggerRef: saveButtonRef,
    headingRef,
  })

  const latestSnapshotId = roadmap.draftStatus?.latestSnapshotId
  const askOpenLatestForPublish = (from?: HTMLElement | null) => {
    if (
      tenantSlug === null ||
      !roadmap.canPublish ||
      latestSnapshotId === undefined
    ) {
      return
    }
    recordPublishRoadmapVisit(from)
    void router.navigate(
      tenantLinks(tenantSlug).snapshot(roadmap.id, latestSnapshotId),
    )
  }
  const openLatestForPublish =
    draftMode && tenantSlug !== null && !roadmap.published
      ? {
          publishing: true,
          available: roadmap.canPublish && latestSnapshotId !== undefined,
          pending: false,
          ask: askOpenLatestForPublish,
        }
      : null
  const headerPublishedState =
    openLatestForPublish ??
    (draftMode ? unpublishRoadmap.headerTrigger : publishedState)

  const activePublication = roadmap.draftStatus?.publication ?? null
  const publicationActions =
    tenantSlug !== null && activePublication !== null ? (
      <Link
        ref={viewPublishedLinkRef}
        {...tenantLinks(tenantSlug).snapshot(
          roadmap.id,
          activePublication.snapshotId,
        )}
        onClick={recordTriggerVisit}
        className={cn(actionLinkClasses, "hover:text-link-hover")}
      >
        {t("roadmaps.draftStatus.viewPublished")}
      </Link>
    ) : undefined
  const publishLatestAction =
    draftMode &&
    tenantSlug !== null &&
    roadmap.canPublish &&
    latestSnapshotId !== undefined ? (
      <Link
        ref={publishLatestLinkRef}
        {...tenantLinks(tenantSlug).snapshot(roadmap.id, latestSnapshotId)}
        onClick={recordPublishLatestVisit}
        className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
      >
        {t("roadmaps.draftStatus.publishLatest")}
      </Link>
    ) : undefined
  const historyAction = hasSnapshots ? (
    <SnapshotsButton
      ref={snapshotsButtonRef}
      variant="link"
      linkTone={roadmap.published ? "inherit" : "link"}
      onOpenHistory={historyPanel.open}
    />
  ) : undefined
  const roadmapEdit = useRoadmapEdit(roadmap, shown)
  const movedMark = useMovedMark({
    roadmapId: roadmap.id,
    items: items.data,
    readAt: items.dataUpdatedAt,
    pageItems,
    groups,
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
    leads.refetch(JOIN_READ)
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
            publishedState={headerPublishedState}
            details={
              <EditableProductDetails
                roadmap={roadmap}
                shown={shown}
                onEdit={roadmapEdit.open}
              />
            }
            access={<AssignedLeads roadmap={roadmap} leads={leads} />}
            hasPrivateEdits={hasPrivateEdits}
            publicationActions={publicationActions}
            historyAction={historyAction}
            publishLatestAction={publishLatestAction}
            publishRoadmapButton={publishRoadmapButtonRef}
            assignedLeads={
              leads.canManageLeads
                ? { count: leads.leads?.length, onShow: showLeads }
                : undefined
            }
            onEditRoadmap={roadmapEdit.open}
            fetching={
              listFetching ||
              items.isFetching ||
              organisations.isFetching ||
              leads.fetching ||
              scratchSync.refreshing
            }
            onRefresh={refresh}
            addItemButton={addItemButtonRef}
            canAddItem={itemDialog.canAdd}
            onAddItem={() => {
              itemDialog.add()
            }}
            navigation={placementsShown ? navigation : undefined}
            itemsView={itemsView}
            onChooseView={chooseView}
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
            publishSnapshot={publishSnapshot}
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
          {historyPanel.shown && tenantSlug !== null && (
            <SnapshotHistoryPanel
              tenantSlug={tenantSlug}
              roadmap={roadmap}
              roadmapTitle={shown.title}
              roadmapUpdatedAt={listUpdatedAt}
              filter={historyPanel.filter}
              onChangeFilter={historyPanel.setFilter}
              onSelectSnapshot={() => {
                recordHistoryVisit()
                historyPanel.navigateAway()
              }}
              onClose={historyPanel.close}
              onReopenRefresh={() => {
                void refetchList(JOIN_READ)
              }}
              finalFocus={historyPanel.finalFocus}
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
          action={action}
          onItemRemoved={focusAddItem}
          // While the items show under their headings, as More's View group once stuck;
          // narrower, the header holds the switch's one button.
          viewSwitch={
            tablet && placementsShown ? (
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

interface RoadmapItemsAreaProps extends Pick<
  RoadmapItemsProps,
  | "roadmapId"
  | "pageItems"
  | "groups"
  | "view"
  | "canEdit"
  | "itemDialog"
  | "movedMark"
  | "action"
  | "onItemRemoved"
  | "viewSwitch"
> {
  /** The roadmap list is being read, as it is again once the roadmap is gone (D11). */
  listFetching: boolean
}

/**
 * The roadmap's items, or what stands in for them while they are read or can't be. The
 * items show by the organisation list, so a read of either that can't be made is the
 * items' failure (ADR-014). An expired session is the list's alert to show, once, above
 * the title, with Reconnect; the items read earlier stay.
 */
function RoadmapItemsArea({
  roadmapId,
  listFetching,
  ...page
}: RoadmapItemsAreaProps) {
  const itemsRead = useRoadmapItems(roadmapId)
  const organisationsRead = useOrganisations()
  const { data: items } = itemsRead
  const { data: organisations } = organisationsRead
  const error = itemsRead.error ?? organisationsRead.error
  const isFetching = itemsRead.isFetching || organisationsRead.isFetching
  const problem = useRoadmapsProblem(error)
  const expired = problem?.kind === "unauthenticated"
  // The list is read again and the page then says the roadmap is not found.
  const gone = isRoadmapGone(itemsRead.error)
  const retry = () => {
    // Only the reads that failed: a good one has nothing to repeat.
    if (itemsRead.error) void itemsRead.refetch()
    if (organisationsRead.error) void organisationsRead.refetch()
  }

  if (items && organisations) {
    return (
      <div className="flex flex-col gap-6">
        {problem && !expired && !gone && (
          <RoadmapsErrorState
            variant="alert"
            subject="items"
            error={problem}
            onRetry={retry}
            retrying={isFetching}
          />
        )}
        <RoadmapItems
          roadmapId={roadmapId}
          items={items}
          organisations={organisations}
          {...page}
        />
      </div>
    )
  }
  if (gone)
    return listFetching ? <RoadmapItemsSkeleton view={page.view} /> : null
  if (expired) return null
  if (problem) {
    return (
      <RoadmapsErrorState
        variant="panel"
        subject="items"
        error={problem}
        onRetry={retry}
        retrying={isFetching}
      />
    )
  }
  return <RoadmapItemsSkeleton view={page.view} />
}
