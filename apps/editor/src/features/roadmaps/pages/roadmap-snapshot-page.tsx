import { Link } from "@tanstack/react-router"
import { FileWarningIcon, LockKeyholeIcon, MapPinOffIcon } from "lucide-react"
import { type ReactNode, use, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { LEFT_OUT } from "@/components/layout/left-out"
import { focusPageTarget } from "@/components/layout/main-focus"
import { StickyHeader } from "@/components/layout/sticky-header"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  otherPublishedSnapshotId,
  resolveSnapshotStatus,
  type RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import { ConnectButton } from "@/features/auth/components/connect-button"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"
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
import { StatusPanel } from "../components/status-panel"
import { groupPageItems, pageItemsOf } from "../editing/page-items"
import { usePendingChanges } from "../editing/pending-changes-context"
import { useSnapshotExitCleanup } from "../editing/use-snapshot-return"
import { hasGroupedItems } from "../group-roadmap-items"
import { JOIN_READ } from "../hooks/roadmap-queries"
import { useItemsView } from "../hooks/use-items-view"
import { useRoadmapLeads } from "../hooks/use-roadmap-leads"
import { useRoadmapSnapshot } from "../hooks/use-roadmap-snapshot"
import { useRoadmap } from "../hooks/use-roadmaps"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { tenantLinks, useWorkspaceLinks } from "../navigation/workspace-links"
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
 * `/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId`: shareable, strictly
 * read-only view of one saved roadmap snapshot (`STY-229` S2, S6, S8; `STY-188` D2,
 * D5–D7, D10–D15). Renders zero edit controls, zero private scratch bars, zero pending
 * overlays, and zero publication write actions, even for an assigned Product Lead or
 * Tenant Admin.
 */
export function RoadmapSnapshotPage({
  roadmapId,
  snapshotId,
}: RoadmapSnapshotPageProps) {
  const { t } = useTranslation()
  const tenantSlug = use(RoadmapScopeContext)
  const links = useWorkspaceLinks()
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const connected = state.status === "connected"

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

  if (outcome?.status === "loaded" && resolvedRoadmap) {
    return (
      <section className="flex flex-1 flex-col">
        <LoadedSnapshotView
          key={`${tenantSlug}/${resolvedRoadmap.id}/${outcome.snapshot.id}`}
          roadmap={resolvedRoadmap}
          snapshot={outcome.snapshot}
          snapshotUpdatedAt={snapshotQuery.dataUpdatedAt}
          roadmapUpdatedAt={roadmapQuery.dataUpdatedAt}
          alertProblem={snapshotProblem ?? listProblem}
          alertSubject={snapshotProblem ? "snapshot" : "roadmaps"}
          fetching={snapshotQuery.isFetching || listFetching}
          retrying={
            (snapshotProblem !== null && snapshotQuery.isFetching) ||
            (listProblem !== null && listFetching)
          }
          onRefresh={() => {
            void roadmapQuery.refetch(JOIN_READ)
            void snapshotQuery.refetch(JOIN_READ)
          }}
          onRetry={() => {
            if (snapshotProblem) void snapshotQuery.refetch(JOIN_READ)
            if (listProblem) void roadmapQuery.refetch(JOIN_READ)
          }}
        />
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
    return (
      <section>
        <StatusPanel
          icon={<FileWarningIcon />}
          title={t("roadmaps.snapshots.unreadable.title")}
          titleAs="h1"
          description={t("roadmaps.snapshots.unreadable.description")}
          action={
            <div className="flex flex-wrap items-center gap-3">
              {backToDraftAction}
              {publishedId !== null && (
                <Link
                  {...tenantLinks(tenantSlug).snapshot(roadmapId, publishedId)}
                  className={cn(buttonVariants({ variant: "secondary" }))}
                >
                  {t("roadmaps.draftStatus.viewPublished")}
                </Link>
              )}
            </div>
          }
        />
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
        <div>{backToDraftAction}</div>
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
  alertProblem: AppError | null
  alertSubject: "snapshot" | "roadmaps"
  fetching: boolean
  retrying: boolean
  onRefresh: () => void
  onRetry: () => void
}

function LoadedSnapshotView({
  roadmap,
  snapshot,
  snapshotUpdatedAt,
  roadmapUpdatedAt,
  alertProblem,
  alertSubject,
  fetching,
  retrying,
  onRefresh,
  onRetry,
}: LoadedSnapshotViewProps) {
  const { t } = useTranslation()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const links = useWorkspaceLinks()
  const bannerRef = useRef<HTMLDivElement>(null)
  const leads = useRoadmapLeads(roadmap, fetching)
  const [itemsView, setItemsView] = useItemsView()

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

  const refresh = () => {
    onRefresh()
    leads.refetch(JOIN_READ)
  }

  const notice = alertProblem ? (
    <RoadmapsErrorState
      variant="alert"
      subject={alertSubject}
      error={alertProblem}
      onRetry={onRetry}
      retrying={retrying}
    />
  ) : undefined

  const access = <AssignedLeads roadmap={roadmap} leads={leads} />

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
      <FramedPaperSnapshot
        roadmapId={roadmap.id}
        snapshot={snapshot}
        status={status}
        bannerRef={bannerRef}
        access={access}
        notice={notice}
        fetching={fetching}
        onRefresh={refresh}
        navigation={placementsShown ? navigation : undefined}
        itemsView={itemsView}
        onChooseView={chooseView}
      >
        {itemsElement}
      </FramedPaperSnapshot>
    )
  }

  // Latest shared draft: calm plain read-only appearance without framed paper (`STY-188` D7).
  return (
    <div data-slot="latest-draft-snapshot-page" className="flex flex-col gap-6">
      {notice}
      <LatestDraftSnapshotBanner
        roadmapId={roadmap.id}
        snapshot={snapshot}
        status={status}
        bannerRef={bannerRef}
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
    </div>
  )
}
