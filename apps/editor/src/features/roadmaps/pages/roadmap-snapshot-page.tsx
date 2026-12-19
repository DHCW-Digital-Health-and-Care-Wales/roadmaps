import { useQueryClient } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { FileWarningIcon, LockKeyholeIcon, MapPinOffIcon } from "lucide-react"
import { type ReactNode, use, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { LEFT_OUT } from "@/components/layout/left-out"
import { focusPageTarget } from "@/components/layout/main-focus"
import { StickyHeader } from "@/components/layout/sticky-header"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  otherPublishedSnapshotId,
  resolveSnapshotStatus,
  type RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import { ConnectButton } from "@/features/auth/components/connect-button"
import { useAuth } from "@/features/auth/use-auth"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { AssignedLeads } from "../components/assigned-leads"
import { FramedPaperSnapshot } from "../components/framed-paper-snapshot"
import { ItemsViewSwitch } from "../components/items-view-switch"
import { LatestDraftSnapshotBanner } from "../components/latest-draft-snapshot-banner"
import { PinnedRoadmapTitle } from "../components/pinned-roadmap-title"
import { PlacementJumpRow } from "../components/placement-jump-row"
import { ProductDetails } from "../components/product-details"
import { ReadOnlyRoadmapItems } from "../components/read-only-roadmap-items"
import { RefreshButton } from "../components/refresh-button"
import { RoadmapsErrorState } from "../components/roadmaps-error-state"
import { SnapshotHistoryPanel } from "../components/snapshot-history-panel"
import { SnapshotsButton } from "../components/snapshots-button"
import { StatusPanel } from "../components/status-panel"
import { groupPageItems, pageItemsOf } from "../editing/page-items"
import { usePendingChanges } from "../editing/pending-changes-context"
import { PublishVersionDialog } from "../editing/publish-version-dialog"
import { PublishVersionNotice } from "../editing/publish-version-notice"
import { useSnapshotPublicationReview } from "../editing/use-snapshot-publication-review"
import { useSnapshotExitCleanup } from "../editing/use-snapshot-return"
import { formatSnapshotTime } from "../format-snapshot-time"
import { hasGroupedItems } from "../group-roadmap-items"
import { JOIN_READ, type RefetchRoadmap } from "../hooks/roadmap-queries"
import {
  cachedSnapshotMetadata,
  invalidateRoadmapSnapshotLists,
  snapshotKeysFor,
} from "../hooks/snapshot-queries"
import { useItemsView } from "../hooks/use-items-view"
import { useRoadmapLeads } from "../hooks/use-roadmap-leads"
import { useRoadmapSnapshot } from "../hooks/use-roadmap-snapshot"
import { useRoadmap } from "../hooks/use-roadmaps"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { useSnapshotHistoryPanel } from "../hooks/use-snapshot-history-panel"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import { useKeepInViewOnViewChange } from "../placement-navigation/use-keep-in-view"
import { usePlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"

export interface RoadmapSnapshotPageProps {
  roadmapId: string
  snapshotId: string
}

function SnapshotNotFoundPanel({ action }: { action: ReactNode }) {
  const { t } = useTranslation()
  return (
    <section>
      <StatusPanel
        icon={<MapPinOffIcon />}
        title={t("roadmaps.snapshots.notFound.title")}
        titleAs="h1"
        description={t("roadmaps.snapshots.notFound.description")}
        action={action}
      />
    </section>
  )
}

/**
 * `/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId`: shareable, read-only view
 * of one saved roadmap snapshot (`STY-229` S2, S6, S8; `STY-188` D2, D5–D7, D10–D15;
 * `STY-218` S3–S8, D2–D7). Renders zero edit controls, zero private scratch bars, and
 * zero pending overlays; members holding `roadmap.canPublish` gain **Publish this
 * version** when the viewed snapshot is not already the active published version.
 */
export function RoadmapSnapshotPage({
  roadmapId,
  snapshotId,
}: RoadmapSnapshotPageProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const links = useWorkspaceLinks()
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const connected = state.status === "connected"
  const personId = heldApiSessionOf(state)?.personId ?? null
  const keys = snapshotKeysFor(personId, tenantSlug)

  const roadmapQuery = useRoadmap(roadmapId)
  const {
    data: roadmap,
    error: listError,
    isFetching: listFetching,
  } = roadmapQuery
  const listProblem = useRoadmapsProblem(listError)
  const removed = usePendingChanges().removed.has(roadmapId)
  const resolvedRoadmap = roadmap && !removed ? roadmap : null

  const snapshotQuery = useRoadmapSnapshot(resolvedRoadmap, snapshotId)
  const snapshotProblem = useRoadmapsProblem(snapshotQuery.error)
  const historyPanel = useSnapshotHistoryPanel(
    tenantSlug,
    roadmapId,
    tenantSlug !== null &&
      snapshotsRepository !== null &&
      resolvedRoadmap !== null,
  )

  useSnapshotExitCleanup(tenantSlug, roadmapId)

  const backToHomeAction = (
    <Link
      {...links.home}
      className={cn(buttonVariants({ variant: "secondary" }))}
    >
      {t("roadmaps.detail.back")}
    </Link>
  )

  const backToDraftAction = (
    <Link
      {...links.roadmap(roadmapId)}
      className={cn(buttonVariants({ variant: "secondary" }))}
    >
      {t("roadmaps.snapshots.backToDraft")}
    </Link>
  )

  // Nothing loaded with a session yet: ask to sign in.
  if (roadmap === undefined && !connected) {
    return (
      <section>
        <StatusPanel
          icon={<LockKeyholeIcon />}
          title={t("roadmaps.detail.title")}
          titleAs="h1"
          description={t("roadmaps.snapshots.connectPrompt")}
          action={<ConnectButton />}
        />
      </section>
    )
  }

  // Outside API mode, outside a tenant, or roadmap unknown/removed: calm non-disclosing 3R1.
  if (
    tenantSlug === null ||
    snapshotsRepository === null ||
    (roadmap === null && !listProblem) ||
    removed
  ) {
    return <SnapshotNotFoundPanel action={backToHomeAction} />
  }

  // Roadmap list failed before any roadmap loaded.
  if (!resolvedRoadmap && listProblem) {
    return (
      <section className="flex flex-col gap-4">
        <RoadmapsErrorState
          variant="panel"
          titleAs="h1"
          error={listProblem}
          onRetry={() => {
            void roadmapQuery.refetch()
          }}
          retrying={listFetching}
        />
        <div>{backToHomeAction}</div>
      </section>
    )
  }

  const outcome = snapshotQuery.data
  const loadedSnapshot =
    outcome?.status === "loaded" ? outcome.snapshot : undefined
  const historyPanelElement =
    historyPanel.shown && resolvedRoadmap !== null ? (
      <SnapshotHistoryPanel
        key={`${tenantSlug}/${resolvedRoadmap.id}`}
        tenantSlug={tenantSlug}
        roadmap={resolvedRoadmap}
        roadmapTitle={loadedSnapshot?.roadmap.title ?? resolvedRoadmap.title}
        roadmapUpdatedAt={roadmapQuery.dataUpdatedAt}
        filter={historyPanel.filter}
        onChangeFilter={historyPanel.setFilter}
        currentSnapshot={loadedSnapshot}
        snapshotUpdatedAt={snapshotQuery.dataUpdatedAt}
        onSelectSnapshot={historyPanel.navigateAway}
        onClose={historyPanel.close}
        onReopenRefresh={() => {
          void roadmapQuery.refetch(JOIN_READ)
          if (loadedSnapshot !== undefined) {
            void snapshotQuery.refetch(JOIN_READ)
          }
        }}
        finalFocus={historyPanel.finalFocus}
      />
    ) : null

  if (loadedSnapshot !== undefined && resolvedRoadmap) {
    const alertProblem = snapshotProblem ?? listProblem
    const notice = alertProblem ? (
      <RoadmapsErrorState
        variant="alert"
        subject={snapshotProblem ? "snapshot" : "roadmaps"}
        error={alertProblem}
        onRetry={() => {
          if (snapshotProblem) void snapshotQuery.refetch(JOIN_READ)
          if (listProblem) void roadmapQuery.refetch(JOIN_READ)
        }}
        retrying={
          (snapshotProblem !== null && snapshotQuery.isFetching) ||
          (listProblem !== null && listFetching)
        }
      />
    ) : undefined
    return (
      <section className="flex flex-1 flex-col">
        <LoadedSnapshotView
          key={`${tenantSlug}/${resolvedRoadmap.id}/${loadedSnapshot.id}`}
          roadmap={resolvedRoadmap}
          snapshot={loadedSnapshot}
          snapshotUpdatedAt={snapshotQuery.dataUpdatedAt}
          roadmapUpdatedAt={roadmapQuery.dataUpdatedAt}
          notice={notice}
          fetching={snapshotQuery.isFetching || listFetching}
          onRefresh={() => {
            void roadmapQuery.refetch(JOIN_READ)
            void snapshotQuery.refetch(JOIN_READ)
            void invalidateRoadmapSnapshotLists(
              queryClient,
              personId,
              tenantSlug,
              roadmapId,
            )
          }}
          refetchRoadmap={() => roadmapQuery.refetch(JOIN_READ)}
          onOpenHistory={historyPanel.open}
        />
        {historyPanelElement}
      </section>
    )
  }

  if (outcome?.status === "not-found") {
    return <SnapshotNotFoundPanel action={backToDraftAction} />
  }

  if (outcome?.status === "unreadable") {
    const publishedId = otherPublishedSnapshotId(
      resolvedRoadmap?.draftStatus,
      snapshotId,
    )
    const knownMeta =
      resolvedRoadmap !== null
        ? cachedSnapshotMetadata(queryClient, keys, roadmapId, snapshotId)
        : undefined
    const knownDate = formatSnapshotTime(knownMeta?.createdAt, t)
    return (
      <section>
        <StatusPanel
          icon={<FileWarningIcon />}
          title={t("roadmaps.snapshots.unreadable.title")}
          titleAs="h1"
          description={
            knownDate !== undefined
              ? t("roadmaps.snapshots.unreadable.descriptionDated", {
                  date: knownDate,
                })
              : t("roadmaps.snapshots.unreadable.description")
          }
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              {resolvedRoadmap !== null && (
                <SnapshotsButton
                  onOpenHistory={historyPanel.open}
                  variant="default"
                  size="default"
                >
                  {t("roadmaps.snapshots.unreadable.chooseAnother")}
                </SnapshotsButton>
              )}
              {backToDraftAction}
              {"snapshot" in links && publishedId !== null && (
                <Link
                  {...links.snapshot(roadmapId, publishedId)}
                  className={cn(buttonVariants({ variant: "secondary" }))}
                >
                  {t("roadmaps.draftStatus.viewPublished")}
                </Link>
              )}
            </div>
          }
        />
        {historyPanelElement}
      </section>
    )
  }

  // 3L5: network/server failure on the snapshot read — retry only the failed snapshot read.
  if (snapshotProblem) {
    return (
      <section className="flex flex-col gap-4">
        <RoadmapsErrorState
          variant="panel"
          titleAs="h1"
          subject="snapshot"
          error={snapshotProblem}
          onRetry={() => {
            void snapshotQuery.refetch()
          }}
          retrying={snapshotQuery.isFetching}
        />
        <div className="flex flex-wrap items-center gap-3">
          {backToDraftAction}
          {resolvedRoadmap !== null &&
            snapshotProblem.kind !== "unauthenticated" && (
              <SnapshotsButton
                onOpenHistory={historyPanel.open}
                size="default"
              />
            )}
        </div>
        {historyPanelElement}
      </section>
    )
  }

  // 3L1: accessible loading state while roadmap or snapshot detail is in flight.
  return (
    <section>
      <div role="status">
        <span className="sr-only">{t("roadmaps.snapshots.loading")}</span>
        <div aria-hidden="true" className="flex flex-col gap-4 pt-1.5">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-7 w-64 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        </div>
      </div>
    </section>
  )
}

interface LoadedSnapshotViewProps {
  roadmap: Roadmap
  snapshot: RoadmapSnapshotDetail
  snapshotUpdatedAt: number
  roadmapUpdatedAt: number
  notice?: ReactNode
  fetching: boolean
  onRefresh: () => void
  refetchRoadmap: RefetchRoadmap
  onOpenHistory: (from: HTMLElement | null) => void
}

function LoadedSnapshotView({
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
  const links = useWorkspaceLinks()
  const bannerRef = useRef<HTMLDivElement>(null)
  const publishNoticeRef = useRef<HTMLDivElement>(null)
  const leads = useRoadmapLeads(roadmap, fetching)
  const [itemsView, setItemsView] = useItemsView()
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
  const canPublishThisVersion = publicationReview.canOpen

  const refresh = () => {
    setRefreshCount((count) => count + 1)
    onRefresh()
    leads.refetch(JOIN_READ)
  }

  const access = <AssignedLeads roadmap={roadmap} leads={leads} />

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

  const publishDialogElement = (
    <PublishVersionDialog
      roadmapId={roadmap.id}
      snapshot={snapshot}
      state={publicationReview}
      notice={() => publishNoticeRef.current}
      returnTo={() => bannerRef.current}
    />
  )

  const itemsElement = (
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
    />
  )

  // Any snapshot older than the latest shared draft uses F · Framed paper (`STY-188` D7).
  if (!status.isLatestDraft) {
    return (
      <>
        <FramedPaperSnapshot
          roadmapId={roadmap.id}
          snapshot={snapshot}
          status={status}
          bannerRef={bannerRef}
          access={access}
          notice={combinedNotice}
          fetching={fetching}
          onRefresh={refresh}
          onOpenHistory={onOpenHistory}
          onPublishVersion={
            canPublishThisVersion ? publicationReview.ask : undefined
          }
          publishingVersion={publicationReview.pending}
          navigation={placementsShown ? navigation : undefined}
          itemsView={itemsView}
          onChooseView={chooseView}
        >
          {itemsElement}
        </FramedPaperSnapshot>
        {publishDialogElement}
      </>
    )
  }

  // Latest shared draft: calm plain read-only appearance without framed paper (`STY-188` D7).
  return (
    <div data-slot="latest-draft-snapshot-page" className="flex flex-col gap-6">
      {combinedNotice}
      <LatestDraftSnapshotBanner
        roadmapId={roadmap.id}
        snapshot={snapshot}
        status={status}
        bannerRef={bannerRef}
        onOpenHistory={onOpenHistory}
        onPublishVersion={
          canPublishThisVersion ? publicationReview.ask : undefined
        }
        publishingVersion={publicationReview.pending}
      />
      <StickyHeader>
        {(stuck) => (
          <div className="flex flex-col gap-3">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <PinnedRoadmapTitle
                title={snapshot.roadmap.title}
                stuck={stuck}
              />
              <div className="flex shrink-0 items-center gap-2">
                {stuck && (
                  <Link
                    {...links.roadmap(roadmap.id)}
                    className={cn(
                      buttonVariants({ variant: "secondary", size: "sm" }),
                    )}
                  >
                    {t("roadmaps.snapshots.backToDraft")}
                  </Link>
                )}
                <RefreshButton fetching={fetching} onRefresh={refresh} />
              </div>
            </div>
            <div
              className={cn(stuck ? "sr-only" : "flex flex-col gap-3")}
              {...(stuck ? LEFT_OUT : {})}
            >
              <ProductDetails roadmap={snapshot.roadmap} />
              {access}
            </div>
            {placementsShown && (
              <PlacementJumpRow
                tablet={tablet}
                stuck={stuck}
                navigation={navigation}
                itemsView={itemsView}
                onChooseView={chooseView}
              />
            )}
          </div>
        )}
      </StickyHeader>
      {itemsElement}
      {publishDialogElement}
    </div>
  )
}
