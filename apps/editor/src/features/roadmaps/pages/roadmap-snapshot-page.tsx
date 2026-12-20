import { useQueryClient } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { FileWarningIcon, LockKeyholeIcon, MapPinOffIcon } from "lucide-react"
import { type ReactNode, use } from "react"
import { useTranslation } from "react-i18next"

import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { RoadmapDraftStatus } from "@/domain/roadmap/roadmap"
import { otherPublishedSnapshotId } from "@/domain/roadmap/roadmap-snapshot"
import { ConnectButton } from "@/features/auth/components/connect-button"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"
import { cn } from "@/lib/utils"

import { RoadmapsErrorState } from "../components/roadmaps-error-state"
import { SnapshotHistoryPanel } from "../components/snapshot-history-panel"
import { SnapshotsButton } from "../components/snapshots-button"
import { StatusPanel } from "../components/status-panel"
import { usePendingChanges } from "../editing/pending-changes-context"
import { useSnapshotExitCleanup } from "../editing/use-snapshot-return"
import { formatSnapshotTime } from "../format-snapshot-time"
import { JOIN_READ } from "../hooks/roadmap-queries"
import {
  cachedSnapshotMetadata,
  invalidateRoadmapSnapshotLists,
  snapshotKeysFor,
} from "../hooks/snapshot-queries"
import { useRoadmapSnapshot } from "../hooks/use-roadmap-snapshot"
import { useRoadmap } from "../hooks/use-roadmaps"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { useSnapshotHistoryPanel } from "../hooks/use-snapshot-history-panel"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useSnapshotsRepository } from "../snapshots-repository-context"
import { LoadedSnapshotView } from "./roadmap-snapshot/loaded-snapshot-view"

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
 * of one saved roadmap snapshot (`STY-229` S2, S6, S8; `STY-188` D2, D5–D6, D10–D15;
 * `STY-218` S3–S8, D2–D7; `STY-250` D1–D5). Renders every saved snapshot in
 * `FramedPaperSnapshot` with zero edit controls, zero private scratch bars, and zero
 * pending overlays; members holding `roadmap.canPublish` gain **Publish this version**
 * when the viewed snapshot is not already the active published version.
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
  useSnapshotExitCleanup(tenantSlug, roadmapId)

  const backToHomeAction = (
    <Link
      {...links.home}
      className={cn(buttonVariants({ variant: "secondary" }))}
    >
      {t("roadmaps.detail.back")}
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
  if (!roadmap && listProblem) {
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

  return (
    <SnapshotDetail
      tenantSlug={tenantSlug}
      roadmapId={roadmapId}
      snapshotId={snapshotId}
      roadmapQuery={roadmapQuery}
      listProblem={listProblem}
    />
  )
}

/**
 * Rendered once the tenant has a snapshots repository and the roadmap is neither
 * unknown nor removed; `roadmap` may still be loading.
 */
function SnapshotDetail({
  tenantSlug,
  roadmapId,
  snapshotId,
  roadmapQuery,
  listProblem,
}: RoadmapSnapshotPageProps & {
  tenantSlug: string
  roadmapQuery: ReturnType<typeof useRoadmap>
  listProblem: AppError | null
}) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const queryClient = useQueryClient()
  const personId = heldApiSessionOf(useAuth().state)?.personId ?? null
  const {
    data: roadmap,
    isFetching: listFetching,
    dataUpdatedAt: roadmapUpdatedAt,
  } = roadmapQuery
  const snapshotQuery = useRoadmapSnapshot(roadmap ?? null, snapshotId)
  const snapshotProblem = useRoadmapsProblem(snapshotQuery.error)
  const historyPanel = useSnapshotHistoryPanel(
    tenantSlug,
    roadmapId,
    Boolean(roadmap),
  )

  // Keep the same live region while the list and then the snapshot load.
  // A failed refresh leaves its cached outcome on screen.
  const outcome =
    snapshotQuery.data ??
    (snapshotProblem && { status: "error" as const, error: snapshotProblem })
  if (!roadmap || !outcome) {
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

  const refetchRoadmap = () => roadmapQuery.refetch(JOIN_READ)
  const backToDraftAction = (
    <Link
      {...links.roadmap(roadmapId)}
      className={cn(buttonVariants({ variant: "secondary" }))}
    >
      {t("roadmaps.snapshots.backToDraft")}
    </Link>
  )

  const loadedSnapshot =
    outcome.status === "loaded" ? outcome.snapshot : undefined
  const historyPanelElement = historyPanel.shown ? (
    <SnapshotHistoryPanel
      key={`${tenantSlug}/${roadmap.id}`}
      tenantSlug={tenantSlug}
      roadmap={roadmap}
      roadmapTitle={loadedSnapshot?.roadmap.title ?? roadmap.title}
      roadmapUpdatedAt={roadmapUpdatedAt}
      filter={historyPanel.filter}
      onChangeFilter={historyPanel.setFilter}
      currentSnapshot={loadedSnapshot}
      snapshotUpdatedAt={snapshotQuery.dataUpdatedAt}
      onSelectSnapshot={historyPanel.navigateAway}
      onClose={historyPanel.close}
      onReopenRefresh={() => {
        void refetchRoadmap()
        if (loadedSnapshot !== undefined) {
          void snapshotQuery.refetch(JOIN_READ)
        }
      }}
      finalFocus={historyPanel.finalFocus}
    />
  ) : null

  switch (outcome.status) {
    case "loaded": {
      const alertProblem = snapshotProblem ?? listProblem
      const notice = alertProblem ? (
        <RoadmapsErrorState
          variant="alert"
          subject={snapshotProblem ? "snapshot" : "roadmaps"}
          error={alertProblem}
          onRetry={() => {
            if (snapshotProblem) void snapshotQuery.refetch(JOIN_READ)
            if (listProblem) void refetchRoadmap()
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
            key={`${tenantSlug}/${roadmap.id}/${outcome.snapshot.id}`}
            roadmap={roadmap}
            snapshot={outcome.snapshot}
            snapshotUpdatedAt={snapshotQuery.dataUpdatedAt}
            roadmapUpdatedAt={roadmapUpdatedAt}
            notice={notice}
            fetching={snapshotQuery.isFetching || listFetching}
            onRefresh={() => {
              void refetchRoadmap()
              void snapshotQuery.refetch(JOIN_READ)
              void invalidateRoadmapSnapshotLists(
                queryClient,
                personId,
                tenantSlug,
                roadmapId,
              )
            }}
            refetchRoadmap={refetchRoadmap}
            onOpenHistory={historyPanel.open}
          />
          {historyPanelElement}
        </section>
      )
    }

    case "not-found":
      return <SnapshotNotFoundPanel action={backToDraftAction} />

    case "unreadable": {
      const keys = snapshotKeysFor(personId, tenantSlug)
      const metadata = cachedSnapshotMetadata(
        queryClient,
        keys,
        roadmapId,
        snapshotId,
      )
      return (
        <UnreadableSnapshotPanel
          roadmapId={roadmapId}
          snapshotId={snapshotId}
          draftStatus={roadmap.draftStatus}
          knownCreatedAt={metadata?.createdAt}
          onOpenHistory={historyPanel.open}
          backToDraft={backToDraftAction}
          historyPanel={historyPanelElement}
        />
      )
    }

    case "error":
      // 3L5: network/server failure on the snapshot read — retry only the failed snapshot read.
      return (
        <section className="flex flex-col gap-4">
          <RoadmapsErrorState
            variant="panel"
            titleAs="h1"
            subject="snapshot"
            error={outcome.error}
            onRetry={() => {
              void snapshotQuery.refetch()
            }}
            retrying={snapshotQuery.isFetching}
          />
          <div className="flex flex-wrap items-center gap-3">
            {backToDraftAction}
            {outcome.error.kind !== "unauthenticated" && (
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
}

/** `3R2` unreadable snapshot recovery panel with optional cached date and published fallback. */
function UnreadableSnapshotPanel({
  roadmapId,
  snapshotId,
  backToDraft,
  draftStatus,
  knownCreatedAt,
  onOpenHistory,
  historyPanel,
}: {
  readonly roadmapId: string
  readonly snapshotId: string
  readonly backToDraft: ReactNode
  readonly draftStatus: RoadmapDraftStatus | undefined
  readonly knownCreatedAt: string | undefined
  readonly onOpenHistory: (from: HTMLElement | null) => void
  readonly historyPanel: ReactNode
}) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const publishedId = otherPublishedSnapshotId(draftStatus, snapshotId)
  const knownDate = formatSnapshotTime(knownCreatedAt, t)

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
            <SnapshotsButton
              onOpenHistory={onOpenHistory}
              variant="default"
              size="default"
            >
              {t("roadmaps.snapshots.unreadable.chooseAnother")}
            </SnapshotsButton>
            {backToDraft}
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
      {historyPanel}
    </section>
  )
}
