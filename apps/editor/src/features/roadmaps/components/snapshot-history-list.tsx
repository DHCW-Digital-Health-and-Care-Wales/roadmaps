import { LoaderCircleIcon } from "lucide-react"
import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import type { AppError } from "@/lib/errors"

import { snapshotTimePrecisions } from "../format-snapshot-time"
import type { HistoryPanelView } from "./history-panel-view"
import { RoadmapsErrorState } from "./roadmaps-error-state"
import { SnapshotHistoryRow } from "./snapshot-history-row"

export interface SnapshotHistoryPagination {
  readonly hasNextPage: boolean
  readonly isFetchingNextPage: boolean
  readonly connected: boolean
  readonly onLoadOlder: () => void
}

function HistoryPaginationFooter({
  olderPageError,
  problem,
  pagination,
}: {
  readonly olderPageError: boolean
  readonly problem: AppError | null
  readonly pagination: SnapshotHistoryPagination
}) {
  const { t } = useTranslation()
  const { hasNextPage, isFetchingNextPage, connected, onLoadOlder } = pagination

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

interface SnapshotHistoryListProps {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly view: HistoryPanelView
  readonly problem: AppError | null
  readonly pagination: SnapshotHistoryPagination
  readonly onAttachRow: (
    rowId: string,
    isViewing: boolean,
    node: HTMLElement | null,
  ) => void
  readonly onSelectRow: (event: MouseEvent) => void
}

/**
 * Loaded rows and keyset pagination control inside `SnapshotHistoryPanel` (`STY-188` S1,
 * S6, D12, D15).
 */
export function SnapshotHistoryList({
  tenantSlug,
  roadmapId,
  view,
  problem,
  pagination,
  onAttachRow,
  onSelectRow,
}: SnapshotHistoryListProps) {
  const { t } = useTranslation()
  const precisions = snapshotTimePrecisions(view.rows)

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
            onAttachNode={onAttachRow}
            onSelect={onSelectRow}
          />
        ))}
      </ul>

      <HistoryPaginationFooter
        olderPageError={view.olderPageError}
        problem={problem}
        pagination={pagination}
      />
    </div>
  )
}
