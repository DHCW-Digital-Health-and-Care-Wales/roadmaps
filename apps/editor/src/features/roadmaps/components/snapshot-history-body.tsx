import { InfoIcon, LoaderCircleIcon } from "lucide-react"
import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { SnapshotHistoryFilter } from "@/domain/roadmap/roadmap-snapshot"

import type { HistoryPanelView } from "./history-panel-view"
import { RoadmapsErrorState } from "./roadmaps-error-state"
import {
  SnapshotHistoryList,
  type SnapshotHistoryPagination,
} from "./snapshot-history-list"

function NeverPublishedSelectionAlert({
  viewingDate,
  onShowAll,
}: {
  readonly viewingDate: string | undefined
  readonly onShowAll: () => void
}) {
  const { t } = useTranslation()
  return (
    <Alert variant="info" role="status">
      <InfoIcon aria-hidden="true" />
      <AlertContent>
        <div className="flex flex-col items-start gap-2.5">
          <AlertDescription>
            {viewingDate !== undefined
              ? t("roadmaps.snapshots.history.neverPublishedSelectionDated", {
                  date: viewingDate,
                })
              : t("roadmaps.snapshots.history.neverPublishedSelection")}
          </AlertDescription>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onShowAll}
          >
            {t("roadmaps.snapshots.history.showAll")}
          </Button>
        </div>
      </AlertContent>
    </Alert>
  )
}

function HistoryLoadingSkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-body-xs text-muted-foreground">
        <LoaderCircleIcon
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin"
        />
        <span>{t("roadmaps.snapshots.history.loading")}</span>
      </div>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
  )
}

function HistoryEmptyState({
  filter,
  onShowAll,
}: {
  readonly filter: SnapshotHistoryFilter
  readonly onShowAll: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-start gap-3 py-2">
      <p className="text-body-xs text-muted-foreground">
        {t(
          filter === "published"
            ? "roadmaps.snapshots.history.nonePublished"
            : "roadmaps.snapshots.history.noneSaved",
        )}
      </p>
      {filter === "published" && (
        <Button type="button" variant="secondary" size="sm" onClick={onShowAll}>
          {t("roadmaps.snapshots.history.showAll")}
        </Button>
      )}
    </div>
  )
}

interface HistoryContentProps {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly filter: SnapshotHistoryFilter
  readonly view: HistoryPanelView
  readonly isFetching: boolean
  readonly pagination: SnapshotHistoryPagination
  readonly onRetryInitial: () => void
  readonly onShowAll: () => void
  readonly onAttachRow: (
    rowId: string,
    isViewing: boolean,
    node: HTMLElement | null,
  ) => void
  readonly onSelectRow: (event: MouseEvent) => void
}

function HistoryContent({
  tenantSlug,
  roadmapId,
  filter,
  view,
  isFetching,
  pagination,
  onRetryInitial,
  onShowAll,
  onAttachRow,
  onSelectRow,
}: HistoryContentProps) {
  const { t } = useTranslation()

  if (view.notFound) {
    return (
      <Alert variant="info" role="status">
        <InfoIcon aria-hidden="true" />
        <AlertContent>
          <AlertDescription>
            {t("roadmaps.snapshots.history.unavailable")}
          </AlertDescription>
        </AlertContent>
      </Alert>
    )
  }

  if (view.initialError && pagination.problem !== null) {
    return (
      <RoadmapsErrorState
        variant="panel"
        titleAs="div"
        subject="snapshotHistory"
        error={pagination.problem}
        onRetry={onRetryInitial}
        retrying={isFetching}
      />
    )
  }

  if (view.initialLoading) {
    return <HistoryLoadingSkeleton />
  }

  if (view.entries.length === 0) {
    return <HistoryEmptyState filter={filter} onShowAll={onShowAll} />
  }

  return (
    <SnapshotHistoryList
      tenantSlug={tenantSlug}
      roadmapId={roadmapId}
      view={view}
      pagination={pagination}
      onAttachRow={onAttachRow}
      onSelectRow={onSelectRow}
    />
  )
}

interface SnapshotHistoryBodyProps {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly filter: SnapshotHistoryFilter
  readonly view: HistoryPanelView
  readonly viewingDate: string | undefined
  readonly announcement: string
  readonly isFetching: boolean
  readonly pagination: SnapshotHistoryPagination
  readonly onRetryInitial: () => void
  readonly onRetryRefresh: () => void
  readonly onShowAll: () => void
  readonly onAttachRow: (
    rowId: string,
    isViewing: boolean,
    node: HTMLElement | null,
  ) => void
  readonly onSelectRow: (event: MouseEvent) => void
}

/**
 * Body content of `SnapshotHistoryPanel`: live-region announcements, stale-refresh and
 * never-published notices, unavailable/error/loading/empty states, and the loaded list.
 */
export function SnapshotHistoryBody({
  tenantSlug,
  roadmapId,
  filter,
  view,
  viewingDate,
  announcement,
  isFetching,
  pagination,
  onRetryInitial,
  onRetryRefresh,
  onShowAll,
  onAttachRow,
  onSelectRow,
}: SnapshotHistoryBodyProps) {
  const { t } = useTranslation()

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {pagination.isFetchingNextPage
          ? t("roadmaps.snapshots.history.loadingOlder")
          : announcement}
      </p>

      {view.refreshError && pagination.problem !== null && (
        <RoadmapsErrorState
          variant="alert"
          subject="snapshotHistory"
          error={pagination.problem}
          onRetry={onRetryRefresh}
          retrying={isFetching}
        />
      )}

      {view.showNeverPublishedNotice && (
        <NeverPublishedSelectionAlert
          viewingDate={viewingDate}
          onShowAll={onShowAll}
        />
      )}

      <HistoryContent
        tenantSlug={tenantSlug}
        roadmapId={roadmapId}
        filter={filter}
        view={view}
        isFetching={isFetching}
        pagination={pagination}
        onRetryInitial={onRetryInitial}
        onShowAll={onShowAll}
        onAttachRow={onAttachRow}
        onSelectRow={onSelectRow}
      />
    </>
  )
}
