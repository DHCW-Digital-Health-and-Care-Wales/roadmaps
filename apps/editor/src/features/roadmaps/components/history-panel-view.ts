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

/**
 * How the read of a history stands: none is true once it is loaded. `notFound` can be true
 * beside a refresh or older-page error, where a session expires after a page is refused.
 */
interface HistoryReadState {
  readonly notFound: boolean
  readonly initialLoading: boolean
  readonly initialError: boolean
  /** Reading the loaded pages again failed, so they may be out of date. */
  readonly refreshError: boolean
  readonly olderPageError: boolean
}

export function historyReadState({
  pages,
  problem,
  isFetchNextPageError,
}: {
  readonly pages: readonly { readonly status: "loaded" | "not-found" }[]
  readonly problem: AppError | null
  readonly isFetchNextPageError: boolean
}): HistoryReadState {
  const notFound = pages.some(({ status }) => status === "not-found")
  const loaded = pages.some(({ status }) => status === "loaded")
  const failed = problem !== null
  return {
    notFound,
    initialLoading: !loaded && !notFound && !failed,
    initialError: !loaded && !notFound && failed,
    refreshError: loaded && failed && !isFetchNextPageError,
    olderPageError: loaded && failed && isFetchNextPageError,
  }
}

export interface HistoryPanelView extends HistoryReadState {
  readonly hasLoadedData: boolean
  readonly rows: readonly RoadmapSnapshotMetadata[]
  readonly entries: readonly HistoryPanelRowEntry[]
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
    reconciledCurrent?.lastPublishedAt === null &&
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

  return {
    ...historyReadState({ pages, problem, isFetchNextPageError }),
    hasLoadedData,
    rows,
    entries,
    isViewingLoaded,
    isViewingNeverPublished,
    showNeverPublishedNotice,
    showViewingBeyondLoaded,
  }
}
