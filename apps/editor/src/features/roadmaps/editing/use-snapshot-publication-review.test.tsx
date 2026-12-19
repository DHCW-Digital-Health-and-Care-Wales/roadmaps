import { act, waitFor } from "@testing-library/react"
import { use } from "react"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  EffectiveSnapshotStatus,
  RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { type RefetchRoadmap, roadmapKeysFor } from "../hooks/roadmap-queries"
import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  createInMemorySnapshotsRepository,
  makeSnapshotDetail,
} from "../testing/in-memory-snapshots-repository"
import { WriteHoldContext } from "../write-hold/write-hold-context"
import { usePendingChangesStore } from "./pending-changes-context"
import { createControlledScratchRepository } from "./testing/controlled-scratch-repository"
import { useScratchSyncController } from "./use-scratch-sync"
import { useSnapshotPublicationReview } from "./use-snapshot-publication-review"

const SESSION = createTestApiSession()
const SNAP_V1 = "0190f1c2-0000-7000-8000-0000000000a1"
const SNAP_V2 = "0190f1c2-0000-7000-8000-0000000000a2"
const SNAP_V3 = "0190f1c2-0000-7000-8000-0000000000a3"
const SNAP_V4 = "0190f1c2-0000-7000-8000-0000000000a4"

const PLACED_ITEM = createTestRoadmapItem("Clinic triage", {
  id: "0190f1c2-0000-7000-8000-000000000101",
  placement: "now",
})
const UNPLACED_ITEM = createTestRoadmapItem("Backlog draft", {
  id: "0190f1c2-0000-7000-8000-000000000102",
  placement: null,
  writtenHorizon: "Soon",
})

function makeRoadmap(overrides: Partial<Roadmap> = {}): Roadmap {
  return createTestRoadmap("nhs-wales-app", "NHS Wales App", {
    published: true,
    canEdit: true,
    canPublish: true,
    itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
    draftStatus: {
      latestSnapshotId: SNAP_V3,
      publication: {
        snapshotId: SNAP_V2,
        publishedAt: "2026-12-10T10:00:00Z",
      },
      hasUnpublishedChanges: true,
    },
    ...overrides,
  })
}

function setup({
  roadmap = makeRoadmap(),
  snapshot = makeSnapshotDetail(SNAP_V1),
  status = {
    isPublished: false,
    isLatestDraft: false,
    otherPublishedSnapshotId: SNAP_V2,
  },
  snapshots = [
    makeSnapshotDetail(SNAP_V1, {
      revision: 1,
      createdAt: "2026-11-18T11:20:00Z",
    }),
    makeSnapshotDetail(SNAP_V2, {
      revision: 2,
      createdAt: "2026-12-10T09:00:00Z",
      isPublished: true,
      lastPublishedAt: "2026-12-10T10:00:00Z",
    }),
    makeSnapshotDetail(SNAP_V3, {
      revision: 3,
      createdAt: "2026-12-14T09:35:00Z",
      isLatestDraft: true,
    }),
  ],
  refetchRoadmap,
}: {
  roadmap?: Roadmap
  snapshot?: RoadmapSnapshotDetail
  status?: EffectiveSnapshotStatus
  snapshots?: readonly RoadmapSnapshotDetail[]
  refetchRoadmap?: RefetchRoadmap
} = {}) {
  let currentRoadmap = roadmap
  let currentSnapshot = snapshot
  let currentRefreshCount = 0
  let currentStatus = status
  const scratchDouble = createControlledScratchRepository(5)
  const repository = createInMemoryRoadmapRepository([currentRoadmap])
  const snapshotsRepo = createInMemorySnapshotsRepository({ snapshots })
  const refetch =
    refetchRoadmap ??
    vi.fn<RefetchRoadmap>(() =>
      Promise.resolve({
        isError: false,
        data: currentRoadmap,
      }),
    )

  const rendered = renderHookWithProviders(
    () => ({
      review: useSnapshotPublicationReview({
        roadmap: currentRoadmap,
        snapshot: currentSnapshot,
        refreshCount: currentRefreshCount,
        status: currentStatus,
        refetchRoadmap: refetch,
      }),
      store: usePendingChangesStore(),
      controller: useScratchSyncController(currentRoadmap.id),
      writeHold: use(WriteHoldContext),
    }),
    {
      authMode: "api",
      authState: apiConnected(SESSION),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
      scope: () => "dhcw",
    },
  )
  rendered.queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
    currentRoadmap,
  ])

  return {
    ...rendered,
    scratchDouble,
    repository,
    snapshotsRepo,
    refetch,
    setRoadmap: (next: Roadmap) => {
      currentRoadmap = next
      rendered.rerender()
    },
    setSnapshot: (
      next: RoadmapSnapshotDetail,
      refreshCount = currentRefreshCount + 1,
    ) => {
      currentSnapshot = next
      currentRefreshCount = refreshCount
      rendered.rerender()
    },
    setStatus: (next: EffectiveSnapshotStatus) => {
      currentStatus = next
      rendered.rerender()
    },
  }
}

describe("useSnapshotPublicationReview (STY-218 S3–S8, D3–D9)", () => {
  it("counts only placed public items, sends explicit expectedPublishedSnapshotId null on first publish, and invalidates both histories", async () => {
    const firstRoadmap = makeRoadmap({
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_V1,
        publication: null,
        hasUnpublishedChanges: true,
      },
    })
    const ctx = setup({
      roadmap: firstRoadmap,
      snapshot: makeSnapshotDetail(SNAP_V1, {
        isLatestDraft: true,
        items: [PLACED_ITEM, UNPLACED_ITEM],
      }),
      status: {
        isPublished: false,
        isLatestDraft: true,
        otherPublishedSnapshotId: null,
      },
    })

    act(() => {
      ctx.result.current.review.ask()
    })
    expect(ctx.result.current.review.open).toBe(true)
    expect(ctx.result.current.review.publicItemCount).toBe(1)
    expect(ctx.result.current.review.expectedPublishedSnapshotId).toBeNull()

    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.privateEdits).toEqual({ kind: "none" })
    })

    const keys = snapshotKeysFor(SESSION.personId, "dhcw")
    const invalidateSpy = vi.spyOn(ctx.queryClient, "invalidateQueries")

    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    expect(ctx.scratchDouble.publishSnapshots[0]?.input).toEqual({
      snapshotId: SNAP_V1,
      expectedPublishedSnapshotId: null,
    })

    const publishedRoadmap = makeRoadmap({
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_V1,
        publication: {
          snapshotId: SNAP_V1,
          publishedAt: "2026-12-19T04:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "published",
        roadmap: publishedRoadmap,
        replayed: false,
      })
    })

    await waitFor(() => {
      expect(ctx.result.current.review.open).toBe(false)
      expect(ctx.result.current.review.notice).toEqual({ kind: "published" })
    })
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: keys.roadmap(firstRoadmap.id),
    })
  })

  it("classifies local synced and direct-visit server private edits (S4, D4)", async () => {
    const ctx = setup()

    act(() => {
      ctx.result.current.store.update("nhs-wales-app", () => ({
        ...NO_CHANGES,
        roadmap: { title: { base: "NHS Wales App", value: "Private title" } },
      }))
    })
    act(() => {
      ctx.result.current.review.ask()
    })
    expect(ctx.result.current.review.privateEdits).toEqual({
      kind: "local-synced",
      count: 1,
    })
    expect(ctx.scratchDouble.privateChecks).toHaveLength(0)

    act(() => {
      ctx.result.current.review.cancel()
      ctx.result.current.store.discard("nhs-wales-app")
    })
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "present" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.privateEdits).toEqual({
        kind: "server-present",
      })
    })
  })

  it("enters S8 check-failed with Retry on transient private-read failure and blocks Retry/confirm under an active write hold (S8, D4)", async () => {
    const ctx = setup()
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.reject(
        new AppError("network", { retryable: true }),
      )
    })
    await waitFor(() => {
      expect(ctx.result.current.review.privateEdits).toEqual({
        kind: "check-failed",
      })
    })

    act(() => {
      void ctx.result.current.writeHold?.hold({
        write: "published",
        landed: false,
        tenantSlug: "dhcw",
        reads: ["roadmaps"],
      })
    })
    expect(ctx.result.current.review.hasActiveWriteHold).toBe(true)
    act(() => {
      ctx.result.current.review.retryPrivateEditsCheck()
      ctx.result.current.review.confirm()
    })
    expect(ctx.result.current.review.privateEdits).toEqual({
      kind: "check-failed",
    })
    expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    expect(ctx.scratchDouble.publishSnapshots).toHaveLength(0)

    act(() => {
      ctx.result.current.writeHold?.release(1)
    })
    act(() => {
      ctx.result.current.review.retryPrivateEditsCheck()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(2)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[1]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.privateEdits).toEqual({ kind: "none" })
    })
  })

  it.each([
    {
      label: "lost publish + edit access",
      refreshed: makeRoadmap({ canPublish: false, canEdit: false }),
      expectedOpen: false,
      expectedNotice: {
        kind: "forbidden",
        editLost: true,
        hasLocalEdits: false,
      },
      expectedPrivate: undefined,
    },
    {
      label: "lost publish access only",
      refreshed: makeRoadmap({ canPublish: false, canEdit: true }),
      expectedOpen: false,
      expectedNotice: {
        kind: "forbidden",
        editLost: false,
        hasLocalEdits: false,
      },
      expectedPrivate: undefined,
    },
    {
      label: "publish + edit still held (cannot drop S4 warning silently)",
      refreshed: makeRoadmap({ canPublish: true, canEdit: true }),
      expectedOpen: true,
      expectedNotice: null,
      expectedPrivate: { kind: "check-failed" },
    },
    {
      label: "publish held while edit ended",
      refreshed: makeRoadmap({ canPublish: true, canEdit: false }),
      expectedOpen: true,
      expectedNotice: null,
      expectedPrivate: { kind: "none" },
    },
  ])(
    "refuses S8 bypass on 403 private-edit read and handles $label (D4, 3W3)",
    async ({ refreshed, expectedOpen, expectedNotice, expectedPrivate }) => {
      const ctx = setup({
        refetchRoadmap: () =>
          Promise.resolve({ isError: false, data: refreshed }),
      })
      act(() => {
        ctx.result.current.review.ask()
      })
      await waitFor(() => {
        expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
      })
      act(() => {
        ctx.scratchDouble.privateChecks[0]?.control.reject(
          new AppError("forbidden", { status: 403 }),
        )
      })

      await waitFor(() => {
        expect(ctx.result.current.review.open).toBe(expectedOpen)
        expect(ctx.result.current.review.notice).toEqual(expectedNotice)
      })
      if (expectedPrivate !== undefined) {
        expect(ctx.result.current.review.privateEdits).toEqual(expectedPrivate)
      }
    },
  )

  it("refuses S8 bypass on 401 private-edit read and expires auth centrally (D4, 3R3)", async () => {
    const ctx = setup()
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.reject(
        new AppError("unauthenticated", { status: 401 }),
      )
    })
    await waitFor(() => {
      expect(ctx.result.current.review.expired).toBe(true)
      expect(ctx.authClient.getSnapshot().status).toBe("expired")
    })
    expect(ctx.result.current.review.privateEdits).toEqual({ kind: "none" })
  })

  it("corrects stale 'latest' wording when a deferred refresh resolves a newer shared draft while keeping the reviewed snapshot selected (D6)", async () => {
    const initial = makeRoadmap({
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: {
          snapshotId: SNAP_V2,
          publishedAt: "2026-12-10T10:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })
    const ctx = setup({
      roadmap: initial,
      snapshot: makeSnapshotDetail(SNAP_V3, { isLatestDraft: true }),
      status: {
        isPublished: false,
        isLatestDraft: true,
        otherPublishedSnapshotId: SNAP_V2,
      },
    })

    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.replacedSnapshot.status).toBe("loaded")
    })
    expect(ctx.result.current.review.effectiveIsLatestDraft).toBe(true)
    expect(ctx.result.current.review.staleLatestWording).toBe(false)

    act(() => {
      ctx.setRoadmap(
        makeRoadmap({
          draftStatus: {
            latestSnapshotId: SNAP_V4,
            publication: {
              snapshotId: SNAP_V2,
              publishedAt: "2026-12-10T10:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      )
    })

    expect(ctx.result.current.review.effectiveIsLatestDraft).toBe(false)
    expect(ctx.result.current.review.staleLatestWording).toBe(true)

    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    expect(ctx.scratchDouble.publishSnapshots[0]?.input).toEqual({
      snapshotId: SNAP_V3,
      expectedPublishedSnapshotId: SNAP_V2,
    })
  })

  it("keeps the reviewed snapshot selected across 3W1 replaced, 3W4 unpublished and already-published 409 conflicts (S7, D6)", async () => {
    const ctx = setup()
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.replacedSnapshot.status).toBe("loaded")
    })

    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "changed",
        roadmap: makeRoadmap({
          draftStatus: {
            latestSnapshotId: SNAP_V3,
            publication: {
              snapshotId: SNAP_V3,
              publishedAt: "2026-12-15T10:00:00Z",
            },
            hasUnpublishedChanges: false,
          },
        }),
      })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.conflict).toEqual({
        kind: "replaced",
        publishedSnapshotId: SNAP_V3,
        publishedAt: "2026-12-15T10:00:00Z",
      })
    })
    expect(ctx.result.current.review.open).toBe(true)
    expect(ctx.result.current.review.expectedPublishedSnapshotId).toBe(SNAP_V3)

    await waitFor(() => {
      expect(ctx.result.current.review.replacedSnapshot.status).toBe("loaded")
    })
    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(2)
    })
    expect(ctx.scratchDouble.publishSnapshots[1]?.input).toEqual({
      snapshotId: SNAP_V1,
      expectedPublishedSnapshotId: SNAP_V3,
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[1]?.control.resolve({
        status: "changed",
        roadmap: makeRoadmap({
          published: false,
          draftStatus: {
            latestSnapshotId: SNAP_V3,
            publication: null,
            hasUnpublishedChanges: true,
          },
        }),
      })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.conflict).toEqual({
        kind: "unpublished",
      })
    })

    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(3)
    })
    expect(ctx.scratchDouble.publishSnapshots[2]?.input).toEqual({
      snapshotId: SNAP_V1,
      expectedPublishedSnapshotId: null,
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[2]?.control.resolve({
        status: "changed",
        roadmap: makeRoadmap({
          published: true,
          draftStatus: {
            latestSnapshotId: SNAP_V3,
            publication: {
              snapshotId: SNAP_V1,
              publishedAt: "2026-12-16T10:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.conflict).toEqual({
        kind: "already-published",
      })
    })
    expect(ctx.result.current.review.notice).toBeNull()
  })

  it("drops canOpen after 3R2 snapshot-unreadable until the snapshot refreshes (D7)", async () => {
    const ctx = setup()
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.replacedSnapshot.status).toBe("loaded")
    })

    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "snapshot-unreadable",
      })
    })

    await waitFor(() => {
      expect(ctx.result.current.review.open).toBe(false)
      expect(ctx.result.current.review.notice).toEqual({
        kind: "snapshot-unreadable",
      })
      expect(ctx.result.current.review.canOpen).toBe(false)
    })

    act(() => {
      ctx.setSnapshot(makeSnapshotDetail(SNAP_V1), 2)
    })
    expect(ctx.result.current.review.canOpen).toBe(true)
  })

  it("opens a write hold on 3W2 unconfirmed response (D7)", async () => {
    const ctx = setup()
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.replacedSnapshot.status).toBe("loaded")
    })

    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "unconfirmed",
      })
    })

    await waitFor(() => {
      expect(ctx.result.current.review.hasActiveWriteHold).toBe(true)
      expect(ctx.result.current.review.canOpen).toBe(false)
    })
  })

  it("withholds the published completion notice when a newer co-lead publication supersedes a replayed publish (D6)", async () => {
    const ctx = setup()
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.canConfirm).toBe(true)
    })

    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })

    const newerPublication = makeRoadmap({
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: {
          snapshotId: SNAP_V3,
          publishedAt: "2026-12-16T12:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    })
    ctx.queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
      newerPublication,
    ])
    vi.spyOn(ctx.repository, "listRoadmaps").mockResolvedValue([
      newerPublication,
    ])

    act(() => {
      ctx.scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "published",
        roadmap: makeRoadmap({
          draftStatus: {
            latestSnapshotId: SNAP_V3,
            publication: {
              snapshotId: SNAP_V1,
              publishedAt: "2026-12-16T11:55:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
        replayed: true,
      })
    })

    await waitFor(() => {
      expect(ctx.result.current.review.open).toBe(false)
    })
    const cached = ctx.queryClient.getQueryData<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
    )
    expect(cached?.[0]?.draftStatus?.publication?.snapshotId).toBe(SNAP_V3)
    expect(ctx.result.current.review.notice).toBeNull()
  })

  it("ignores retryPrivateEditsCheck when closed or expired and wires 3R3 reconnect recheck without auto-submitting (S6, D7)", async () => {
    const ctx = setup()

    // Closed dialog: retryPrivateEditsCheck is a no-op.
    act(() => {
      ctx.result.current.review.retryPrivateEditsCheck()
    })
    expect(ctx.scratchDouble.privateChecks).toHaveLength(0)

    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.canConfirm).toBe(true)
    })

    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[0]?.control.reject(
        new AppError("unauthenticated", { status: 401 }),
      )
    })
    await waitFor(() => {
      expect(ctx.result.current.review.expired).toBe(true)
      expect(ctx.result.current.review.canConfirm).toBe(false)
    })

    // Expired dialog: retryPrivateEditsCheck is a no-op.
    act(() => {
      ctx.result.current.review.retryPrivateEditsCheck()
    })
    expect(ctx.scratchDouble.privateChecks).toHaveLength(1)

    act(() => {
      ctx.authClient.setState(apiConnected(SESSION))
    })
    await waitFor(() => {
      expect(ctx.result.current.review.recheck).toBe("rechecked")
      expect(ctx.scratchDouble.privateChecks).toHaveLength(2)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[1]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.canConfirm).toBe(true)
    })
    expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
  })

  it("closes open and expired dialogs on permission loss or person-mismatch (ADR-018, ADR-019)", async () => {
    const ctx = setup()

    // (a) Open unconfirmed dialog closes when canPublish is lost.
    act(() => {
      ctx.result.current.review.ask()
    })
    expect(ctx.result.current.review.open).toBe(true)
    act(() => {
      ctx.setRoadmap(makeRoadmap({ canPublish: false }))
    })
    expect(ctx.result.current.review.open).toBe(false)

    // (b) Open unconfirmed dialog closes on person-mismatch.
    act(() => {
      ctx.setRoadmap(makeRoadmap({ canPublish: true }))
    })
    act(() => {
      ctx.result.current.review.ask()
    })
    expect(ctx.result.current.review.open).toBe(true)
    act(() => {
      ctx.heldState.discard("person-mismatch")
    })
    expect(ctx.result.current.review.open).toBe(false)

    // (c) After a 401 the dialog stays open without resubmitting, then closes on person-mismatch.
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks.length).toBeGreaterThanOrEqual(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks.at(-1)?.control.resolve({
        status: "absent",
      })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.canConfirm).toBe(true)
    })
    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[0]?.control.reject(
        new AppError("unauthenticated", { status: 401 }),
      )
    })
    await waitFor(() => {
      expect(ctx.result.current.review.expired).toBe(true)
      expect(ctx.result.current.review.open).toBe(true)
    })
    act(() => {
      ctx.heldState.discard("person-mismatch")
    })
    expect(ctx.result.current.review.open).toBe(false)
    expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
  })

  it("drops late publish answers after person-mismatch and retains same-session 403 notices until let-go (ADR-018, ADR-019)", async () => {
    const ctx = setup()

    // (d) Late answer after person-mismatch leaves no notice and no list-cache patch.
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.canConfirm).toBe(true)
    })
    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    act(() => {
      ctx.heldState.discard("person-mismatch")
    })
    const latePublished = makeRoadmap({
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: {
          snapshotId: SNAP_V1,
          publishedAt: "2026-12-19T05:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })
    await act(async () => {
      ctx.scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "published",
        roadmap: latePublished,
        replayed: false,
      })
      await Promise.resolve()
    })
    expect(ctx.result.current.review.notice).toBeNull()
    const cached = ctx.queryClient.getQueryData<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
    )
    expect(cached?.[0]?.draftStatus?.publication?.snapshotId).toBe(SNAP_V2)

    // (e) A 403 forbidden notice survives a same-session syncAccess detach, then clears on person-mismatch.
    vi.spyOn(ctx.repository, "listRoadmaps").mockResolvedValue([
      makeRoadmap({ canPublish: false, canEdit: true }),
    ])
    act(() => {
      ctx.result.current.review.ask()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.privateChecks).toHaveLength(2)
    })
    act(() => {
      ctx.scratchDouble.privateChecks[1]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(ctx.result.current.review.canConfirm).toBe(true)
    })
    act(() => {
      ctx.result.current.review.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.publishSnapshots).toHaveLength(2)
    })
    act(() => {
      ctx.scratchDouble.publishSnapshots[1]?.control.reject(
        new AppError("forbidden", { status: 403 }),
      )
    })
    await waitFor(() => {
      expect(ctx.result.current.review.notice).toEqual({
        kind: "forbidden",
        editLost: false,
        hasLocalEdits: false,
      })
    })
    await act(async () => {
      await ctx.result.current.controller?.syncAccess(
        makeRoadmap({ canPublish: false, canEdit: false }),
        [],
      )
    })
    expect(ctx.result.current.review.notice).toEqual({
      kind: "forbidden",
      editLost: false,
      hasLocalEdits: false,
    })
    act(() => {
      ctx.heldState.discard("person-mismatch")
    })
    expect(ctx.result.current.review.notice).toBeNull()
  })
})
