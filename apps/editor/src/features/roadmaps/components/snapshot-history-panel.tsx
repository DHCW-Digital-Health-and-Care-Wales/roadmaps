import { useQueryClient } from "@tanstack/react-query"
import { InfoIcon, LoaderCircleIcon } from "lucide-react"
import { type MouseEvent, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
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
import { Skeleton } from "@/components/ui/skeleton"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  reconcileSnapshotRow,
  type SnapshotHistoryFilter,
} from "@/domain/roadmap/roadmap-snapshot"
import { useAuth } from "@/features/auth/use-auth"
import { useSessionCheck } from "@/features/auth/use-session-check"

import { isPrimaryPlainClick } from "../editing/use-snapshot-return"
import {
  formatSnapshotTime,
  snapshotTimePrecisions,
} from "../format-snapshot-time"
import { JOIN_READ } from "../hooks/roadmap-queries"
import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { useHistoryPanelFocus } from "../hooks/use-history-panel-focus"
import { useRoadmapSnapshots } from "../hooks/use-roadmap-snapshots"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { ContentText } from "./content-text"
import {
  type CurrentHistorySnapshot,
  deriveHistoryPanelView,
} from "./history-panel-view"
import { RoadmapsErrorState } from "./roadmaps-error-state"
import { SegmentedSwitch } from "./segmented-switch"
import { SnapshotHistoryRow } from "./snapshot-history-row"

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
  const queryClient = useQueryClient()
  const { state } = useAuth()
  const connected = state.status === "connected"
  const personId = heldApiSessionOf(state)?.personId ?? null

  const history = useRoadmapSnapshots(roadmap, filter)
  const problem = useRoadmapsProblem(history.error)

  const reopenedRef = useRef(false)
  const reconciledFiltersRef = useRef(new Set<SnapshotHistoryFilter>())

  const view = deriveHistoryPanelView({
    filter,
    pages: history.data?.pages ?? [],
    problem,
    isFetchNextPageError: history.isFetchNextPageError,
    currentSnapshot,
    currentDraftStatus: roadmap.draftStatus,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
  })
  const precisions = snapshotTimePrecisions(view.rows)
  const viewingDate = currentSnapshot
    ? formatSnapshotTime(currentSnapshot.createdAt, t)
    : undefined

  // A refused history read (403/404 mapped to non-disclosing not-found) may mean the
  // person's access changed or the roadmap retired: recheck the session (`STY-113` D15)
  // and drop the sibling filter's cached rows so switching back cannot resurface them.
  useSessionCheck(connected && view.notFound, history.dataUpdatedAt, 0)
  useEffect(() => {
    if (!view.notFound || personId === null) return
    const sibling: SnapshotHistoryFilter =
      filter === "all" ? "published" : "all"
    reconciledFiltersRef.current.delete(sibling)
    queryClient.removeQueries({
      queryKey: snapshotKeysFor(personId, tenantSlug).list(roadmap.id, sibling),
      exact: true,
    })
  }, [filter, personId, queryClient, roadmap.id, tenantSlug, view.notFound])

  // Reconcile cached pages in place when reopening the panel or switching to a filter
  // that was cached before a co-lead's change (`S8`, `D14`), without double-fetching
  // uncached first opens.
  const hasCachedPages = history.data !== undefined
  const refetchHistory = history.refetch
  useEffect(() => {
    if (!connected) return
    if (!reopenedRef.current) {
      reopenedRef.current = true
      onReopenRefresh?.()
    }
    if (reconciledFiltersRef.current.has(filter)) return
    reconciledFiltersRef.current.add(filter)
    if (hasCachedPages) {
      void refetchHistory(JOIN_READ)
    }
  }, [connected, filter, hasCachedPages, onReopenRefresh, refetchHistory])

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
  } = useHistoryPanelFocus({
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
    if (!isPrimaryPlainClick(event)) return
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

          {view.showNeverPublishedNotice && (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertContent>
                <div className="flex flex-col items-start gap-2.5">
                  <AlertDescription>
                    {viewingDate !== undefined
                      ? t(
                          "roadmaps.snapshots.history.neverPublishedSelectionDated",
                          { date: viewingDate },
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

          {view.notFound ? (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertContent>
                <AlertDescription>
                  {t("roadmaps.snapshots.history.unavailable")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          ) : view.initialError && problem !== null ? (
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
          ) : view.initialLoading ? (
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
          ) : view.rows.length === 0 ? (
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
                  onClick={handleShowAll}
                >
                  {t("roadmaps.snapshots.history.showAll")}
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <ul
                aria-label={t("roadmaps.snapshots.history.listLabel")}
                className="flex flex-col border-t border-border"
              >
                {view.rows.map((row) => {
                  const isViewing = row.id === currentSnapshot?.id
                  const effective = reconcileSnapshotRow(row, {
                    currentDraftStatus: roadmap.draftStatus,
                    listUpdatedAt: history.dataUpdatedAt,
                    roadmapUpdatedAt,
                  })
                  return (
                    <SnapshotHistoryRow
                      key={row.id}
                      tenantSlug={tenantSlug}
                      roadmapId={roadmap.id}
                      row={row}
                      precision={precisions.get(row.id) ?? "minute"}
                      effective={effective}
                      isViewing={isViewing}
                      onAttachNode={attachRow}
                      onSelect={handleSelectRow}
                    />
                  )
                })}
              </ul>

              {view.olderPageError && problem !== null ? (
                <RoadmapsErrorState
                  variant="alert"
                  subject="snapshotHistoryMore"
                  error={problem}
                  onRetry={handleLoadOlder}
                  retrying={history.isFetchingNextPage}
                />
              ) : (
                history.hasNextPage && (
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={history.isFetchingNextPage || !connected}
                      focusableWhenDisabled
                      aria-busy={history.isFetchingNextPage}
                      onClick={handleLoadOlder}
                    >
                      {history.isFetchingNextPage && (
                        <LoaderCircleIcon
                          data-icon="inline-start"
                          aria-hidden="true"
                          className="animate-spin"
                        />
                      )}
                      {history.isFetchingNextPage
                        ? t("roadmaps.snapshots.history.loadingOlder")
                        : t("roadmaps.snapshots.history.loadOlder")}
                    </Button>
                  </div>
                )
              )}
            </div>
          )}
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
