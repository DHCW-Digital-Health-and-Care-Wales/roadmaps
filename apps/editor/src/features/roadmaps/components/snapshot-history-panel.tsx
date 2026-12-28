import { InfoIcon } from "lucide-react"
import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { SnapshotHistoryFilter } from "@/domain/roadmap/roadmap-snapshot"
import { isPlainClick } from "@/lib/plain-click"

import {
  formatSnapshotTime,
  snapshotTimePrecisions,
} from "../format-snapshot-time"
import { JOIN_READ } from "../hooks/roadmap-queries"
import { useHistoryPanelPosition } from "../hooks/use-history-panel-position"
import { useRoadmapSnapshots } from "../hooks/use-roadmap-snapshots"
import type { ComparisonLinkTo } from "../navigation/workspace-links"
import { ContentText } from "./content-text"
import {
  type CurrentHistorySnapshot,
  deriveHistoryPanelView,
} from "./history-panel-view"
import { RoadmapsErrorState } from "./roadmaps-error-state"
import { SegmentedSwitch } from "./segmented-switch"
import { SnapshotHistoryContent } from "./snapshot-history-content"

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
  /**
   * Chooses a version to compare with `currentSnapshot`, which is marked and can't be
   * chosen, rather than one to open (`STY-286` S10): where each choice leads.
   */
  comparisonLinkTo?: ComparisonLinkTo | undefined
  /** Called right before navigating to a chosen snapshot (closes panel & records return focus). */
  onSelectSnapshot: (snapshotId: string) => void
  onClose: () => void
  /** Optional hook to reconcile current roadmap/snapshot status when reopening history (`S8`, `D14`). */
  onReopenRefresh?: (() => void) | undefined
  finalFocus: () => HTMLElement | boolean
}

/**
 * `1B` snapshot history panel (`STY-188` S1, S6–S8, D2, D6, D12–D15): a `SidePanel` of the
 * roadmap's saved versions, to open one or, with `comparisonLinkTo`, to compare one with the
 * version behind the panel (`STY-286` S10).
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
  comparisonLinkTo,
  onSelectSnapshot,
  onClose,
  onReopenRefresh,
  finalFocus,
}: SnapshotHistoryPanelProps) {
  const { t } = useTranslation()
  const snapshots = useRoadmapSnapshots(roadmap, filter, { onReopenRefresh })
  const { query: history, problem } = snapshots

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
  // Counts the version behind the panel, whether or not its row is loaded.
  const precisions = snapshotTimePrecisions([
    ...(currentSnapshot ? [currentSnapshot] : []),
    ...view.rows.filter(({ id }) => id !== currentSnapshot?.id),
  ])
  const viewingDate = currentSnapshot
    ? formatSnapshotTime(
        currentSnapshot.createdAt,
        t,
        precisions.get(currentSnapshot.id),
      )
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

  const handleSelectRow = (event: MouseEvent, rowId: string) => {
    if (event.defaultPrevented || !isPlainClick(event)) return
    if (view.hasLoadedData) saveScrollPosition()
    onSelectSnapshot(rowId)
  }

  return (
    <SidePanel
      ref={attachContent}
      open
      onClose={handleClose}
      initialFocus={initialFocus}
      finalFocus={finalFocus}
      onKeyDown={markUserInteracted}
      onPointerDown={markUserInteracted}
    >
      <DialogHeader>
        <DialogTitle>{t("roadmaps.snapshots.history.title")}</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          <ContentText value={roadmapTitle} />
        </DialogDescription>
        {comparisonLinkTo && viewingDate !== undefined && (
          <p className="text-body-xs">
            {t("roadmaps.snapshots.history.chooseToCompare", {
              date: viewingDate,
            })}
          </p>
        )}
        {!comparisonLinkTo &&
          view.showViewingBeyondLoaded &&
          viewingDate !== undefined && (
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
        <p role="status" aria-live="polite" className="sr-only">
          {history.isFetchingNextPage
            ? t("roadmaps.snapshots.history.loadingOlder")
            : announcement}
        </p>

        {view.refreshError && problem !== null && (
          <RoadmapsErrorState
            variant="alert"
            subject="snapshotHistory"
            error={problem}
            onRetry={() => {
              void history.refetch(JOIN_READ)
            }}
            retrying={history.isFetching}
          />
        )}

        {view.showNeverPublishedNotice && !comparisonLinkTo && (
          <Alert variant="info" role="status">
            <InfoIcon aria-hidden="true" />
            <AlertContent>
              <div className="flex flex-col items-start gap-2.5">
                <AlertDescription>
                  {viewingDate !== undefined
                    ? t(
                        "roadmaps.snapshots.history.neverPublishedSelectionDated",
                        {
                          date: viewingDate,
                        },
                      )
                    : t("roadmaps.snapshots.history.neverPublishedSelection")}
                </AlertDescription>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleShowAll}
                >
                  {t("roadmaps.snapshots.history.showAll")}
                </Button>
              </div>
            </AlertContent>
          </Alert>
        )}

        <SnapshotHistoryContent
          tenantSlug={tenantSlug}
          roadmapId={roadmap.id}
          filter={filter}
          view={view}
          precisions={precisions}
          snapshots={snapshots}
          comparisonLinkTo={comparisonLinkTo}
          onLoadOlder={handleLoadOlder}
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
    </SidePanel>
  )
}
