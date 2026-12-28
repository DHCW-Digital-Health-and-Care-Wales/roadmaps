import { InfoIcon, LoaderCircleIcon } from "lucide-react"
import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { SnapshotHistoryFilter } from "@/domain/roadmap/roadmap-snapshot"

import type { SnapshotTimePrecision } from "../format-snapshot-time"
import type { useRoadmapSnapshots } from "../hooks/use-roadmap-snapshots"
import type { ComparisonLinkTo } from "../navigation/workspace-links"
import type { HistoryPanelView } from "./history-panel-view"
import { RoadmapsErrorState } from "./roadmaps-error-state"
import { SnapshotHistoryRow } from "./snapshot-history-row"

type RoadmapSnapshots = ReturnType<typeof useRoadmapSnapshots>

interface SnapshotHistoryContentProps {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly filter: SnapshotHistoryFilter
  readonly view: HistoryPanelView
  readonly precisions: ReadonlyMap<string, SnapshotTimePrecision>
  readonly snapshots: RoadmapSnapshots
  readonly comparisonLinkTo: ComparisonLinkTo | undefined
  readonly onLoadOlder: () => void
  readonly onShowAll: () => void
  readonly onAttachRow: (
    rowId: string,
    isViewing: boolean,
    node: HTMLElement | null,
  ) => void
  readonly onSelectRow: (event: MouseEvent, rowId: string) => void
}

export function SnapshotHistoryContent({
  tenantSlug,
  roadmapId,
  filter,
  view,
  precisions,
  snapshots,
  comparisonLinkTo,
  onLoadOlder,
  onShowAll,
  onAttachRow,
  onSelectRow,
}: SnapshotHistoryContentProps) {
  const { t } = useTranslation()
  const { query: history, problem } = snapshots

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

  if (view.initialError && problem !== null) {
    return (
      <RoadmapsErrorState
        variant="panel"
        titleAs="div"
        subject="snapshotHistory"
        error={problem}
        onRetry={() => {
          void history.refetch()
        }}
        retrying={history.isFetching}
      />
    )
  }

  if (view.initialLoading) {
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

  if (view.entries.length === 0) {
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
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onShowAll}
          >
            {t("roadmaps.snapshots.history.showAll")}
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <ul
        aria-label={t("roadmaps.snapshots.history.listLabel")}
        className="flex flex-col border-t border-border"
      >
        {view.entries.map(({ row, effective, isViewing }) => (
          <SnapshotHistoryRow
            key={row.id}
            tenantSlug={tenantSlug}
            roadmapId={roadmapId}
            row={row}
            precision={precisions.get(row.id) ?? "minute"}
            effective={effective}
            isViewing={isViewing}
            comparisonLinkTo={comparisonLinkTo}
            onAttachNode={onAttachRow}
            onSelect={onSelectRow}
          />
        ))}
      </ul>

      <HistoryPaginationFooter
        olderPageError={view.olderPageError}
        snapshots={snapshots}
        onLoadOlder={onLoadOlder}
      />
    </div>
  )
}

function HistoryPaginationFooter({
  olderPageError,
  snapshots,
  onLoadOlder,
}: {
  readonly olderPageError: boolean
  readonly snapshots: RoadmapSnapshots
  readonly onLoadOlder: () => void
}) {
  const { t } = useTranslation()
  const {
    query: { hasNextPage, isFetchingNextPage },
    connected,
    problem,
  } = snapshots

  if (olderPageError && problem !== null) {
    return (
      <RoadmapsErrorState
        variant="alert"
        subject="snapshotHistoryMore"
        error={problem}
        onRetry={onLoadOlder}
        retrying={isFetchingNextPage}
      />
    )
  }

  if (!hasNextPage) return null

  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={isFetchingNextPage || !connected}
        focusableWhenDisabled
        aria-busy={isFetchingNextPage}
        onClick={onLoadOlder}
      >
        {isFetchingNextPage && (
          <LoaderCircleIcon
            data-icon="inline-start"
            aria-hidden="true"
            className="animate-spin"
          />
        )}
        {isFetchingNextPage
          ? t("roadmaps.snapshots.history.loadingOlder")
          : t("roadmaps.snapshots.history.loadOlder")}
      </Button>
    </div>
  )
}
