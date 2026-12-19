import { act, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { type RefetchRoadmap, roadmapKeysFor } from "../hooks/roadmap-queries"
import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { useRoadmap } from "../hooks/use-roadmaps"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  createInMemorySnapshotsRepository,
  makeSnapshotDetail,
} from "../testing/in-memory-snapshots-repository"
import { usePendingChangesStore } from "./pending-changes-context"
import { createControlledScratchRepository } from "./testing/controlled-scratch-repository"
import { useScratchSyncController } from "./use-scratch-sync"
import { useUnpublishRoadmap } from "./use-unpublish-roadmap"

const SESSION = createTestApiSession()
const SNAP_V1 = "0190f1c2-0000-7000-8000-0000000000a1"
const SNAP_V2 = "0190f1c2-0000-7000-8000-0000000000a2"

function makeRoadmap(overrides: Partial<Roadmap> = {}): Roadmap {
  return createTestRoadmap("nhs-wales-app", "NHS Wales App", {
    published: true,
    canEdit: true,
    canPublish: true,
    itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
    draftStatus: {
      latestSnapshotId: SNAP_V2,
      publication: {
        snapshotId: SNAP_V1,
        publishedAt: "2026-12-10T10:00:00Z",
      },
      hasUnpublishedChanges: true,
    },
    ...overrides,
  })
}

function setup({
  roadmap = makeRoadmap(),
  refetchList,
}: {
  roadmap?: Roadmap
  refetchList?: RefetchRoadmap
} = {}) {
  let currentRoadmap = roadmap
  const scratchDouble = createControlledScratchRepository(5)
  const repository = createInMemoryRoadmapRepository([currentRoadmap])
  const snapshotsRepo = createInMemorySnapshotsRepository({
    snapshots: [makeSnapshotDetail(SNAP_V1)],
  })
  const refetch =
    refetchList ??
    vi.fn<RefetchRoadmap>(() =>
      Promise.resolve({
        isError: false,
        data: currentRoadmap,
      }),
    )

  const rendered = renderHookWithProviders(
    () => {
      useRoadmap(currentRoadmap.id)
      return {
        unpublish: useUnpublishRoadmap(currentRoadmap, refetch),
        store: usePendingChangesStore(),
        controller: useScratchSyncController(currentRoadmap.id),
      }
    },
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
    refetch,
    setRoadmap: (next: Roadmap) => {
      currentRoadmap = next
      rendered.rerender()
    },
  }
}

describe("useUnpublishRoadmap (STY-218 S3, S7, D5–D7, D9)", () => {
  it("refreshes before opening confirmation, resolves published snapshot metadata, sends unpublish and invalidates both histories", async () => {
    const ctx = setup()
    const keys = snapshotKeysFor(SESSION.personId, "dhcw")
    const invalidateSpy = vi.spyOn(ctx.queryClient, "invalidateQueries")

    act(() => {
      ctx.result.current.unpublish.headerTrigger.ask()
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.open).toBe(true)
      expect(ctx.result.current.unpublish.publishedSnapshot.status).toBe(
        "loaded",
      )
    })
    expect(ctx.refetch).toHaveBeenCalledTimes(1)

    act(() => {
      ctx.result.current.unpublish.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.unpublishes).toHaveLength(1)
    })

    const unpublished = makeRoadmap({
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_V2,
        publication: null,
        hasUnpublishedChanges: true,
      },
    })
    vi.spyOn(ctx.repository, "listRoadmaps").mockResolvedValue([unpublished])
    act(() => {
      ctx.scratchDouble.unpublishes[0]?.control.resolve({
        status: "unpublished",
        roadmap: unpublished,
        replayed: false,
      })
    })

    await waitFor(() => {
      expect(ctx.result.current.unpublish.open).toBe(false)
      expect(ctx.result.current.unpublish.notice).toEqual({
        kind: "unpublished",
      })
    })
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: keys.roadmap("nhs-wales-app"),
    })
    const cached = ctx.queryClient.getQueryData<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
    )
    expect(cached?.[0]?.published).toBe(false)
  })

  it.each([
    {
      label: "already unpublished",
      refetchList: () =>
        Promise.resolve({
          isError: false,
          data: makeRoadmap({
            published: false,
            draftStatus: {
              latestSnapshotId: SNAP_V2,
              publication: null,
              hasUnpublishedChanges: true,
            },
          }),
        }),
      expectedNotice: { kind: "already-unpublished" },
    },
    {
      label: "refresh network failure",
      refetchList: () =>
        Promise.resolve({
          isError: true,
          error: new AppError("network", { retryable: true }),
        }),
      expectedNotice: { kind: "refresh-failed", error: "network" },
    },
    {
      label: "lost canPublish only on refresh",
      refetchList: () =>
        Promise.resolve({
          isError: false,
          data: makeRoadmap({ canPublish: false, canEdit: true }),
        }),
      expectedNotice: { kind: "forbidden", editLost: false },
    },
    {
      label: "lost canPublish and canEdit on refresh",
      refetchList: () =>
        Promise.resolve({
          isError: false,
          data: makeRoadmap({ canPublish: false, canEdit: false }),
        }),
      expectedNotice: { kind: "forbidden", editLost: true },
    },
  ])(
    "handles $label on pre-confirm refresh without opening confirmation (D5)",
    async ({ refetchList, expectedNotice }) => {
      const ctx = setup({ refetchList })
      act(() => {
        ctx.result.current.unpublish.headerTrigger.ask()
      })
      await waitFor(() => {
        expect(ctx.result.current.unpublish.notice).toEqual(expectedNotice)
      })
      expect(ctx.result.current.unpublish.open).toBe(false)
    },
  )

  it("refuses letting a replayed unpublish overwrite a later co-lead publication in cache using server timestamps (D6)", async () => {
    const ctx = setup()
    act(() => {
      ctx.result.current.unpublish.headerTrigger.ask()
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.open).toBe(true)
    })

    act(() => {
      ctx.result.current.unpublish.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.unpublishes).toHaveLength(1)
    })

    const laterPublished = makeRoadmap({
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_V2,
        publication: {
          snapshotId: SNAP_V2,
          publishedAt: "2026-12-10T10:05:00Z",
        },
        hasUnpublishedChanges: false,
      },
    })
    ctx.queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
      laterPublished,
    ])
    vi.spyOn(ctx.repository, "listRoadmaps").mockResolvedValue([laterPublished])

    act(() => {
      ctx.scratchDouble.unpublishes[0]?.control.resolve({
        status: "unpublished",
        roadmap: makeRoadmap({
          published: false,
          draftStatus: {
            latestSnapshotId: SNAP_V2,
            publication: null,
            hasUnpublishedChanges: true,
          },
        }),
        replayed: true,
      })
    })

    await waitFor(() => {
      expect(ctx.result.current.unpublish.open).toBe(false)
    })
    const cached = ctx.queryClient.getQueryData<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
    )
    expect(cached?.[0]?.draftStatus?.publication?.snapshotId).toBe(SNAP_V2)
  })

  it("handles 3W3 403 on unpublish: shows publish-only notice when canEdit remains, and suppresses duplicate notice when editLost + local edits exist (D7)", async () => {
    const ctxPublishOnly = setup()
    vi.spyOn(ctxPublishOnly.repository, "listRoadmaps").mockResolvedValue([
      makeRoadmap({ canPublish: false, canEdit: true }),
    ])
    act(() => {
      ctxPublishOnly.result.current.unpublish.headerTrigger.ask()
    })
    await waitFor(() => {
      expect(ctxPublishOnly.result.current.unpublish.open).toBe(true)
    })
    act(() => {
      ctxPublishOnly.result.current.unpublish.confirm()
    })
    await waitFor(() => {
      expect(ctxPublishOnly.scratchDouble.unpublishes).toHaveLength(1)
    })
    act(() => {
      ctxPublishOnly.scratchDouble.unpublishes[0]?.control.reject(
        new AppError("forbidden", { status: 403 }),
      )
    })
    await waitFor(() => {
      expect(ctxPublishOnly.result.current.unpublish.notice).toEqual({
        kind: "forbidden",
        editLost: false,
      })
    })

    const ctxEditLost = setup()
    vi.spyOn(ctxEditLost.repository, "listRoadmaps").mockResolvedValue([
      makeRoadmap({ canPublish: false, canEdit: false }),
    ])
    const activeController = ctxEditLost.result.current.controller
    expect(activeController).not.toBeNull()
    if (activeController === null) throw new Error("expected controller")
    const syncAccessSpy = vi.spyOn(activeController, "syncAccess")
    act(() => {
      ctxEditLost.result.current.store.update("nhs-wales-app", () => ({
        ...NO_CHANGES,
        roadmap: { title: { base: "NHS Wales App", value: "Private edit" } },
      }))
      ctxEditLost.result.current.unpublish.headerTrigger.ask()
    })
    await waitFor(() => {
      expect(ctxEditLost.result.current.unpublish.open).toBe(true)
    })
    act(() => {
      ctxEditLost.result.current.unpublish.confirm()
    })
    await waitFor(() => {
      expect(ctxEditLost.scratchDouble.unpublishes).toHaveLength(1)
    })
    act(() => {
      ctxEditLost.scratchDouble.unpublishes[0]?.control.reject(
        new AppError("forbidden", { status: 403 }),
      )
    })
    await waitFor(() => {
      expect(ctxEditLost.result.current.unpublish.open).toBe(false)
      expect(syncAccessSpy).toHaveBeenCalled()
    })
    expect(ctxEditLost.result.current.unpublish.notice).toBeNull()
  })

  it("handles 3R3 401 -> reconnect -> failed recheck -> Retry -> successful recheck with zero auto-submit (S6, D7)", async () => {
    let calls = 0
    const ctx = setup({
      refetchList: () => {
        calls += 1
        if (calls === 1) {
          return Promise.resolve({ isError: false, data: makeRoadmap() })
        }
        if (calls === 2) {
          return Promise.resolve({
            isError: true,
            error: new AppError("network", { retryable: true }),
          })
        }
        return Promise.resolve({ isError: false, data: makeRoadmap() })
      },
    })

    act(() => {
      ctx.result.current.unpublish.headerTrigger.ask()
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.open).toBe(true)
    })

    act(() => {
      ctx.result.current.unpublish.confirm()
    })
    await waitFor(() => {
      expect(ctx.scratchDouble.unpublishes).toHaveLength(1)
    })
    act(() => {
      ctx.scratchDouble.unpublishes[0]?.control.reject(
        new AppError("unauthenticated", { status: 401 }),
      )
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.expired).toBe(true)
      expect(ctx.result.current.unpublish.open).toBe(true)
    })

    act(() => {
      ctx.authClient.setState(apiConnected(SESSION))
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.recheck).toBe("failed")
    })
    expect(ctx.result.current.unpublish.expired).toBe(false)
    expect(ctx.scratchDouble.unpublishes).toHaveLength(1)

    act(() => {
      ctx.result.current.unpublish.confirm()
    })
    expect(ctx.scratchDouble.unpublishes).toHaveLength(1)

    act(() => {
      ctx.result.current.unpublish.retryRecheck()
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.recheck).toBe("rechecked")
    })
    expect(ctx.scratchDouble.unpublishes).toHaveLength(1)
  })
})
