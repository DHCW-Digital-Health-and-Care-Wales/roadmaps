import { describe, expect, it } from "vitest"

import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import type { ListSnapshotsOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import { AppError } from "@/lib/errors"

import { deriveHistoryPanelView } from "./history-panel-view"

const V1 = "019b0000-0000-7000-8000-000000001001"
const V2 = "019b0000-0000-7000-8000-000000001002"
const V3 = "019b0000-0000-7000-8000-000000001003"

function makeRow(
  overrides: Partial<RoadmapSnapshotMetadata> & { id: string },
): RoadmapSnapshotMetadata {
  return {
    revision: 1,
    kind: "save",
    createdAt: "2026-12-10T09:00:00Z",
    author: { kind: "person", displayName: "Carys Evans" },
    note: null,
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
    ...overrides,
  }
}

function loaded(
  snapshots: readonly RoadmapSnapshotMetadata[],
  nextBeforeRevision: number | null = null,
): ListSnapshotsOutcome {
  return { status: "loaded", page: { snapshots, nextBeforeRevision } }
}

describe("deriveHistoryPanelView (STY-188 S6, S7, D13–D15)", () => {
  it("reports initialLoading before pages or errors arrive", () => {
    const view = deriveHistoryPanelView({
      filter: "all",
      pages: [],
      problem: null,
      isFetchNextPageError: false,
    })
    expect(view.initialLoading).toBe(true)
    expect(view.initialError).toBe(false)
    expect(view.notFound).toBe(false)
    expect(view.hasLoadedData).toBe(false)
  })

  it("distinguishes initial failure, refresh failure and older-page failure while keeping loaded rows", () => {
    const network = new AppError("network", { retryable: true })
    const row = makeRow({ id: V2, revision: 2 })

    const initial = deriveHistoryPanelView({
      filter: "all",
      pages: [],
      problem: network,
      isFetchNextPageError: false,
    })
    expect(initial.initialError).toBe(true)
    expect(initial.initialLoading).toBe(false)

    const refresh = deriveHistoryPanelView({
      filter: "all",
      pages: [loaded([row])],
      problem: network,
      isFetchNextPageError: false,
    })
    expect(refresh.refreshError).toBe(true)
    expect(refresh.olderPageError).toBe(false)
    expect(refresh.rows).toEqual([row])

    const older = deriveHistoryPanelView({
      filter: "all",
      pages: [loaded([row], 2)],
      problem: network,
      isFetchNextPageError: true,
    })
    expect(older.olderPageError).toBe(true)
    expect(older.refreshError).toBe(false)
    expect(older.rows).toEqual([row])
  })

  it("treats any not-found page as unavailable without showing loading or initialError", () => {
    const view = deriveHistoryPanelView({
      filter: "published",
      pages: [{ status: "not-found" }],
      problem: null,
      isFetchNextPageError: false,
    })
    expect(view.notFound).toBe(true)
    expect(view.initialLoading).toBe(false)
    expect(view.initialError).toBe(false)
  })

  it("shows never-published selection notice in Published versions only when other published rows exist, and suppresses it once a fresher draftStatus publishes the open snapshot", () => {
    const published = makeRow({
      id: V1,
      revision: 1,
      isPublished: true,
      lastPublishedAt: "2026-12-10T09:05:00Z",
    })
    const neverPublished = makeRow({
      id: V2,
      revision: 2,
      isLatestDraft: true,
      isPublished: false,
      lastPublishedAt: null,
    })

    const withPublishedRows = deriveHistoryPanelView({
      filter: "published",
      pages: [loaded([published])],
      problem: null,
      isFetchNextPageError: false,
      currentSnapshot: neverPublished,
    })
    expect(withPublishedRows.showNeverPublishedNotice).toBe(true)
    expect(withPublishedRows.showViewingBeyondLoaded).toBe(false)

    // Never duplicates the notice when nothing has ever been published (empty list explains that).
    const emptyPublished = deriveHistoryPanelView({
      filter: "published",
      pages: [loaded([])],
      problem: null,
      isFetchNextPageError: false,
      currentSnapshot: neverPublished,
    })
    expect(emptyPublished.showNeverPublishedNotice).toBe(false)
    expect(emptyPublished.showViewingBeyondLoaded).toBe(false)

    // A co-lead published the open snapshot since the detail read: fresher draftStatus clears the notice.
    const coLeadPublished = deriveHistoryPanelView({
      filter: "published",
      pages: [loaded([published])],
      problem: null,
      isFetchNextPageError: false,
      currentSnapshot: neverPublished,
      currentDraftStatus: {
        latestSnapshotId: V2,
        publication: {
          snapshotId: V2,
          publishedAt: "2026-12-15T10:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
      snapshotUpdatedAt: 100,
      roadmapUpdatedAt: 200,
    })
    expect(coLeadPublished.isViewingNeverPublished).toBe(false)
    expect(coLeadPublished.showNeverPublishedNotice).toBe(false)
    expect(coLeadPublished.showViewingBeyondLoaded).toBe(true)
  })

  it("shows the off-page viewing heading cue only when the open snapshot matches the active filter and is not yet loaded (D13)", () => {
    const newer = makeRow({
      id: V3,
      revision: 5,
      isPublished: true,
      lastPublishedAt: "2026-12-14T10:00:00Z",
    })
    const olderPublished = makeRow({
      id: V1,
      revision: 1,
      isPublished: false,
      lastPublishedAt: "2026-11-18T14:25:00Z",
    })

    const beyondPage = deriveHistoryPanelView({
      filter: "all",
      pages: [loaded([newer], 5)],
      problem: null,
      isFetchNextPageError: false,
      currentSnapshot: olderPublished,
    })
    expect(beyondPage.isViewingLoaded).toBe(false)
    expect(beyondPage.showViewingBeyondLoaded).toBe(true)

    const nowLoaded = deriveHistoryPanelView({
      filter: "all",
      pages: [loaded([newer], 5), loaded([olderPublished], null)],
      problem: null,
      isFetchNextPageError: false,
      currentSnapshot: olderPublished,
      currentDraftStatus: {
        latestSnapshotId: V3,
        publication: {
          snapshotId: V1,
          publishedAt: "2026-12-16T08:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
      historyUpdatedAt: 100,
      roadmapUpdatedAt: 200,
    })
    expect(nowLoaded.isViewingLoaded).toBe(true)
    expect(nowLoaded.showViewingBeyondLoaded).toBe(false)
    expect(nowLoaded.entries).toEqual([
      {
        row: newer,
        effective: {
          isPublished: false,
          isLatestDraft: true,
          lastPublishedAt: "2026-12-14T10:00:00Z",
        },
        isViewing: false,
      },
      {
        row: olderPublished,
        effective: {
          isPublished: true,
          isLatestDraft: false,
          lastPublishedAt: "2026-12-16T08:00:00Z",
        },
        isViewing: true,
      },
    ])
  })
})
