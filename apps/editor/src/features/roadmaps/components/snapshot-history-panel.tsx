import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { SnapshotHistoryFilter } from "@/domain/roadmap/roadmap-snapshot"
import { isPlainClick } from "@/lib/plain-click"

import { formatSnapshotTime } from "../format-snapshot-time"
import { JOIN_READ } from "../hooks/roadmap-queries"
import { useHistoryPanelPosition } from "../hooks/use-history-panel-position"
import { useRoadmapSnapshots } from "../hooks/use-roadmap-snapshots"
import { ContentText } from "./content-text"
import {
  type CurrentHistorySnapshot,
  deriveHistoryPanelView,
} from "./history-panel-view"
import { SegmentedSwitch } from "./segmented-switch"
import { SnapshotHistoryBody } from "./snapshot-history-body"

export interface SnapshotHistoryPanelProps {
  tenantSlug: string
  roadmap: Roadmap
  roadmapTitle: LocalisedText
  roadmapUpdatedAt: number
  filter: SnapshotHistoryFilter
  onChangeFilter: (filter: SnapshotHistoryFilter) => void
  /**
   * Snapshot currently open behind the panel, if any (`STY-188` S7, D13, `1B5`).
   * Used to mark **Viewing**, focus the current row on reopen, explain a
   * never-published selection in **Published versions**, or show its date in the
   * heading when it lies beyond the loaded pages.
   */
  currentSnapshot?: CurrentHistorySnapshot | undefined
  snapshotUpdatedAt?: number | undefined
  /** Called right before navigating to a chosen snapshot (closes panel & records return focus). */
  onSelectSnapshot: () => void
  onClose: () => void
  /** Optional hook to reconcile current roadmap/snapshot status when reopening history (`S8`, `D14`). */
  onReopenRefresh?: (() => void) | undefined
  finalFocus: () => HTMLElement | boolean
}

/**
 * `1B` snapshot history panel (`STY-188` S1, S6–S8, D2, D6, D12–D15): a right-hand
 * side panel on desktop and a bottom sheet on phones (`DialogContent position="right"`).
 */
export function SnapshotHistoryPanel({
  tenantSlug,
  roadmap,
  roadmapTitle,
  roadmapUpdatedAt,
  filter,
  onChangeFilter,
  currentSnapshot,
  snapshotUpdatedAt,
  onSelectSnapshot,
  onClose,
  onReopenRefresh,
  finalFocus,
}: SnapshotHistoryPanelProps) {
  const { t } = useTranslation()
  const {
    query: history,
    problem,
    connected,
  } = useRoadmapSnapshots(roadmap, filter, { onReopenRefresh })

  const view = deriveHistoryPanelView({
    filter,
    pages: history.data?.pages ?? [],
    problem,
    isFetchNextPageError: history.isFetchNextPageError,
    currentSnapshot,
    currentDraftStatus: roadmap.draftStatus,
    historyUpdatedAt: history.dataUpdatedAt,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
  })
  const viewingDate = currentSnapshot
    ? formatSnapshotTime(currentSnapshot.createdAt, t)
    : undefined

  const {
    announcement,
    attachAllFilter,
    attachContent,
    attachBody,
    attachRow,
    initialFocus,
    markUserInteracted,
    saveScrollPosition,
    prepareFilterSwitch,
    prepareShowAll,
    prepareLoadOlder,
  } = useHistoryPanelPosition({
    tenantSlug,
    roadmapId: roadmap.id,
    filter,
    hasLoadedData: view.hasLoadedData,
    rows: view.rows,
    isViewingLoaded: view.isViewingLoaded,
    isFetchingNextPage: history.isFetchingNextPage,
    isFetchNextPageError: history.isFetchNextPageError,
  })

  const handleSwitchFilter = (next: SnapshotHistoryFilter) => {
    if (next === filter) return
    prepareFilterSwitch()
    onChangeFilter(next)
  }

  const handleShowAll = () => {
    prepareShowAll()
    handleSwitchFilter("all")
  }

  const handleLoadOlder = () => {
    prepareLoadOlder()
    void history.fetchNextPage()
  }

  const handleClose = () => {
    if (view.hasLoadedData) saveScrollPosition()
    onClose()
  }

  const handleSelectRow = (event: MouseEvent) => {
    if (event.defaultPrevented || !isPlainClick(event)) return
    if (view.hasLoadedData) saveScrollPosition()
    onSelectSnapshot()
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) handleClose()
      }}
    >
      <DialogContent
        ref={attachContent}
        position="right"
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        closeLabel={t("common.close")}
        onKeyDown={markUserInteracted}
        onPointerDown={markUserInteracted}
      >
        <DialogHeader>
          <DialogTitle>{t("roadmaps.snapshots.history.title")}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            <ContentText value={roadmapTitle} />
          </DialogDescription>
          {view.showViewingBeyondLoaded && viewingDate !== undefined && (
            <p
              data-slot="viewing-beyond-loaded"
              className="text-body-xs text-muted-foreground"
            >
              {t("roadmaps.snapshots.history.viewingHeading", {
                date: viewingDate,
              })}
            </p>
          )}
        </DialogHeader>
        <div className="pinned:shrink-0 pinned:border-b pinned:border-border pinned:px-6 pinned:py-3">
          <SegmentedSwitch
            label={t("roadmaps.snapshots.history.filterLabel")}
            value={filter}
            onChoose={handleSwitchFilter}
            size="sm"
            choices={[
              {
                value: "all",
                label: t("roadmaps.snapshots.history.filterAll"),
                ref: attachAllFilter,
              },
              {
                value: "published",
                label: t("roadmaps.snapshots.history.filterPublished"),
              },
            ]}
          />
        </div>
        <DialogBody ref={attachBody}>
          <SnapshotHistoryBody
            tenantSlug={tenantSlug}
            roadmapId={roadmap.id}
            filter={filter}
            view={view}
            problem={problem}
            viewingDate={viewingDate}
            announcement={announcement}
            isFetching={history.isFetching}
            pagination={{
              hasNextPage: history.hasNextPage,
              isFetchingNextPage: history.isFetchingNextPage,
              connected,
              onLoadOlder: handleLoadOlder,
            }}
            onRetryInitial={() => {
              void history.refetch()
            }}
            onRetryRefresh={() => {
              void history.refetch(JOIN_READ)
            }}
            onShowAll={handleShowAll}
            onAttachRow={attachRow}
            onSelectRow={handleSelectRow}
          />
        </DialogBody>
        <DialogFooter>
          <DialogClose variant="default">
            {t("roadmaps.snapshots.history.done")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
