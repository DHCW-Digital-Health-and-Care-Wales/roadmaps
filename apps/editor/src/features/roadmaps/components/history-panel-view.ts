import type { RoadmapDraftStatus } from "@/domain/roadmap/roadmap"
import {
  flattenSnapshotPages,
  type ReconciledSnapshotRow,
  reconcileSnapshotRow,
  type RoadmapSnapshotMetadata,
  type SnapshotHistoryFilter,
} from "@/domain/roadmap/roadmap-snapshot"
import type { ListSnapshotsOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import type { AppError } from "@/lib/errors"

export type CurrentHistorySnapshot = Pick<
  RoadmapSnapshotMetadata,
  "id" | "createdAt" | "isPublished" | "isLatestDraft" | "lastPublishedAt"
>

interface HistoryPanelRowEntry {
  readonly row: RoadmapSnapshotMetadata
  readonly effective: ReconciledSnapshotRow
  readonly isViewing: boolean
}

export interface HistoryPanelViewInput {
  readonly filter: SnapshotHistoryFilter
  readonly pages: readonly ListSnapshotsOutcome[]
  readonly problem: AppError | null
  readonly isFetchNextPageError: boolean
  readonly currentSnapshot?: CurrentHistorySnapshot | undefined
  readonly currentDraftStatus?: RoadmapDraftStatus | undefined
  /** Query `dataUpdatedAt` of the snapshot history list read. */
  readonly historyUpdatedAt?: number | undefined
  /** Query `dataUpdatedAt` of the open snapshot detail read, if any. */
  readonly snapshotUpdatedAt?: number | undefined
  /** Query `dataUpdatedAt` of the roadmaps list read supplying `currentDraftStatus`. */
  readonly roadmapUpdatedAt?: number | undefined
}

export interface HistoryPanelView {
  readonly notFound: boolean
  readonly hasLoadedData: boolean
  readonly rows: readonly RoadmapSnapshotMetadata[]
  readonly entries: readonly HistoryPanelRowEntry[]
  readonly initialError: boolean
  readonly refreshError: boolean
  readonly olderPageError: boolean
  readonly initialLoading: boolean
  readonly isViewingLoaded: boolean
  readonly isViewingNeverPublished: boolean
  readonly showNeverPublishedNotice: boolean
  readonly showViewingBeyondLoaded: boolean
}

/**
 * Pure view-state derivation for `SnapshotHistoryPanel` (`STY-188` S1, S6, S7, D13–D15):
 * distinguishes initial loading, non-disclosing unavailable (`not-found`), initial/refresh/
 * older-page failures, reconciles each row's markers against a fresher `draftStatus`,
 * derives the S7 never-published selection notice, and derives the D13 off-page viewing
 * heading cue.
 */
export function deriveHistoryPanelView({
  filter,
  pages,
  problem,
  isFetchNextPageError,
  currentSnapshot,
  currentDraftStatus,
  historyUpdatedAt,
  snapshotUpdatedAt,
  roadmapUpdatedAt,
}: HistoryPanelViewInput): HistoryPanelView {
  const notFound = pages.some((page) => page.status === "not-found")
  const loadedPages = pages
    .filter((page) => page.status === "loaded")
    .map((page) => page.page)
  const hasLoadedData = loadedPages.length > 0
  const rows = flattenSnapshotPages(loadedPages)

  const currentSnapshotId = currentSnapshot?.id
  const entries: HistoryPanelRowEntry[] = rows.map((row) => ({
    row,
    effective: reconcileSnapshotRow(row, {
      currentDraftStatus,
      snapshotUpdatedAt: historyUpdatedAt,
      roadmapUpdatedAt,
    }),
    isViewing: row.id === currentSnapshotId,
  }))
  const isViewingLoaded = entries.some((entry) => entry.isViewing)

  const reconciledCurrent =
    currentSnapshot !== undefined
      ? reconcileSnapshotRow(currentSnapshot, {
          currentDraftStatus,
          snapshotUpdatedAt,
          roadmapUpdatedAt,
        })
      : null
  const isViewingNeverPublished =
    reconciledCurrent !== null &&
    reconciledCurrent.lastPublishedAt === null &&
    !reconciledCurrent.isPublished

  const showNeverPublishedNotice =
    filter === "published" && rows.length > 0 && isViewingNeverPublished

  // D13: show the linked version's date in the heading when it matches the active
  // filter and lies beyond the currently loaded pages (never auto-fetching intervening pages).
  const showViewingBeyondLoaded =
    currentSnapshot !== undefined &&
    hasLoadedData &&
    !isViewingLoaded &&
    !(filter === "published" && (rows.length === 0 || isViewingNeverPublished))

  const initialError = !hasLoadedData && !notFound && problem !== null
  const refreshError =
    hasLoadedData && !isFetchNextPageError && problem !== null
  const olderPageError =
    hasLoadedData && isFetchNextPageError && problem !== null
  const initialLoading = !hasLoadedData && !notFound && !initialError

  return {
    notFound,
    hasLoadedData,
    rows,
    entries,
    initialError,
    refreshError,
    olderPageError,
    initialLoading,
    isViewingLoaded,
    isViewingNeverPublished,
    showNeverPublishedNotice,
    showViewingBeyondLoaded,
  }
}
