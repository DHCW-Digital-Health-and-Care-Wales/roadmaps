import { Link } from "@tanstack/react-router"
import { FileWarningIcon, LockKeyholeIcon, MapPinOffIcon } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { RoadmapDraftStatus } from "@/domain/roadmap/roadmap"
import { otherPublishedSnapshotId } from "@/domain/roadmap/roadmap-snapshot"
import { ConnectButton } from "@/features/auth/components/connect-button"
import type { AppError } from "@/lib/errors"
import { cn } from "@/lib/utils"

import { RoadmapsErrorState } from "../../components/roadmaps-error-state"
import { SnapshotsButton } from "../../components/snapshots-button"
import { StatusPanel } from "../../components/status-panel"
import { formatSnapshotTime } from "../../format-snapshot-time"
import { useWorkspaceLinks } from "../../navigation/workspace-links"

function BackToHomeLink() {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  return (
    <Link
      {...links.home}
      className={cn(buttonVariants({ variant: "secondary" }))}
    >
      {t("roadmaps.detail.back")}
    </Link>
  )
}

function BackToDraftLink({ roadmapId }: { readonly roadmapId: string }) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  return (
    <Link
      {...links.roadmap(roadmapId)}
      className={cn(buttonVariants({ variant: "secondary" }))}
    >
      {t("roadmaps.snapshots.backToDraft")}
    </Link>
  )
}

/** Prompt shown when a snapshot link opens before a session has loaded any roadmap. */
export function SnapshotConnectPrompt() {
  const { t } = useTranslation()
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

/** Calm non-disclosing `3R1` panel for unavailable roadmaps or snapshot links. */
export function SnapshotNotFoundPanel(
  props:
    | { readonly backTo: "home" }
    | { readonly backTo: "draft"; readonly roadmapId: string },
) {
  const { t } = useTranslation()
  return (
    <section>
      <StatusPanel
        icon={<MapPinOffIcon />}
        title={t("roadmaps.snapshots.notFound.title")}
        titleAs="h1"
        description={t("roadmaps.snapshots.notFound.description")}
        action={
          props.backTo === "home" ? (
            <BackToHomeLink />
          ) : (
            <BackToDraftLink roadmapId={props.roadmapId} />
          )
        }
      />
    </section>
  )
}

/** Error panel when the roadmap list itself failed before any roadmap could load. */
export function SnapshotListErrorPanel({
  error,
  retrying,
  onRetry,
}: {
  readonly error: AppError
  readonly retrying: boolean
  readonly onRetry: () => void
}) {
  return (
    <section className="flex flex-col gap-4">
      <RoadmapsErrorState
        variant="panel"
        titleAs="h1"
        error={error}
        onRetry={onRetry}
        retrying={retrying}
      />
      <div>
        <BackToHomeLink />
      </div>
    </section>
  )
}

/** `3R2` unreadable snapshot recovery panel with optional cached date and published fallback. */
export function UnreadableSnapshotPanel({
  roadmapId,
  snapshotId,
  hasRoadmap,
  draftStatus,
  knownCreatedAt,
  onOpenHistory,
  historyPanel,
}: {
  readonly roadmapId: string
  readonly snapshotId: string
  readonly hasRoadmap: boolean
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
            {hasRoadmap && (
              <SnapshotsButton
                onOpenHistory={onOpenHistory}
                variant="default"
                size="default"
              >
                {t("roadmaps.snapshots.unreadable.chooseAnother")}
              </SnapshotsButton>
            )}
            <BackToDraftLink roadmapId={roadmapId} />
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

/** `3L5` network/server failure panel on the snapshot read, retrying only the snapshot read. */
export function SnapshotLoadErrorPanel({
  roadmapId,
  hasRoadmap,
  error,
  retrying,
  onRetry,
  onOpenHistory,
  historyPanel,
}: {
  readonly roadmapId: string
  readonly hasRoadmap: boolean
  readonly error: AppError
  readonly retrying: boolean
  readonly onRetry: () => void
  readonly onOpenHistory: (from: HTMLElement | null) => void
  readonly historyPanel: ReactNode
}) {
  return (
    <section className="flex flex-col gap-4">
      <RoadmapsErrorState
        variant="panel"
        titleAs="h1"
        subject="snapshot"
        error={error}
        onRetry={onRetry}
        retrying={retrying}
      />
      <div className="flex flex-wrap items-center gap-3">
        <BackToDraftLink roadmapId={roadmapId} />
        {hasRoadmap && error.kind !== "unauthenticated" && (
          <SnapshotsButton onOpenHistory={onOpenHistory} size="default" />
        )}
      </div>
      {historyPanel}
    </section>
  )
}

/** `3L1` accessible loading state while the roadmap or snapshot detail is in flight. */
export function SnapshotLoadingSkeleton() {
  const { t } = useTranslation()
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
