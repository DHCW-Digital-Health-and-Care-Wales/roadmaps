import { act, waitFor } from "@testing-library/react"
import { use } from "react"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { type RefetchRoadmap, roadmapKeysFor } from "../hooks/roadmap-queries"
import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { useRoadmap } from "../hooks/use-roadmaps"
import { WriteHoldContext } from "../write-hold/write-hold-context"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"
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
        writeHold: use(WriteHoldContext),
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

async function openConfirmation(ctx: ReturnType<typeof setup>) {
  act(() => {
    ctx.result.current.unpublish.headerTrigger.ask()
  })
  await waitFor(() => {
    expect(ctx.result.current.unpublish.open).toBe(true)
  })
}

async function rejectConfirmation(
  ctx: ReturnType<typeof setup>,
  error: AppError,
) {
  await openConfirmation(ctx)
  act(() => {
    ctx.result.current.unpublish.confirm()
  })
  await waitFor(() => {
    expect(ctx.scratchDouble.unpublishes).toHaveLength(1)
  })
  act(() => {
    ctx.scratchDouble.unpublishes[0]?.control.reject(error)
  })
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
    // D6: completion notice must never claim the roadmap is unpublished once a newer publication holds cache.
    expect(ctx.result.current.unpublish.notice).toBeNull()
  })

  it("sets canConfirm to false when an active write hold opens while confirmation is open (D7)", async () => {
    const ctx = setup()
    act(() => {
      ctx.result.current.unpublish.headerTrigger.ask()
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.open).toBe(true)
      expect(ctx.result.current.unpublish.canConfirm).toBe(true)
    })

    act(() => {
      void ctx.result.current.writeHold?.hold({
        write: "published",
        landed: false,
        tenantSlug: "dhcw",
        reads: ["roadmaps"],
      })
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.canConfirm).toBe(false)
    })
    act(() => {
      ctx.result.current.unpublish.confirm()
    })
    expect(ctx.scratchDouble.unpublishes).toHaveLength(0)
  })

  it("calls controller.syncAccess and suppresses duplicate notice when edit access ends with local edits on unpublish 403 (3W3, D7)", async () => {
    const ctx = setup()
    vi.spyOn(ctx.repository, "listRoadmaps").mockResolvedValue([
      makeRoadmap({ canPublish: false, canEdit: false }),
    ])
    const activeController = ctx.result.current.controller
    expect(activeController).not.toBeNull()
    if (activeController === null) throw new Error("expected controller")
    const syncAccessSpy = vi.spyOn(activeController, "syncAccess")
    act(() => {
      ctx.result.current.store.update("nhs-wales-app", () => ({
        ...NO_CHANGES,
        roadmap: { title: { base: "NHS Wales App", value: "Private edit" } },
      }))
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
        new AppError("forbidden", { status: 403 }),
      )
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.open).toBe(false)
      expect(syncAccessSpy).toHaveBeenCalled()
    })
    expect(ctx.result.current.unpublish.notice).toBeNull()
  })

  it("wires 3R3 401 into usePublicationRecheck without auto-submitting on reconnect (S6, D7)", async () => {
    const ctx = setup()

    await rejectConfirmation(
      ctx,
      new AppError("unauthenticated", { status: 401 }),
    )
    await waitFor(() => {
      expect(ctx.result.current.unpublish.expired).toBe(true)
      expect(ctx.result.current.unpublish.canConfirm).toBe(false)
    })

    act(() => {
      ctx.authClient.setState(apiConnected(SESSION))
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.recheck).toBe("rechecked")
      expect(ctx.result.current.unpublish.canConfirm).toBe(true)
    })
    expect(ctx.scratchDouble.unpublishes).toHaveLength(1)
  })

  it("closes an unconfirmed dialog when publish permission ends", async () => {
    const ctx = setup()
    await openConfirmation(ctx)
    act(() => {
      ctx.setRoadmap(makeRoadmap({ canPublish: false }))
    })
    expect(ctx.result.current.unpublish.open).toBe(false)
  })

  it("closes an expired dialog on person mismatch", async () => {
    const ctx = setup()
    await rejectConfirmation(
      ctx,
      new AppError("unauthenticated", { status: 401 }),
    )
    await waitFor(() => {
      expect(ctx.result.current.unpublish.expired).toBe(true)
    })
    expect(ctx.result.current.unpublish.open).toBe(true)
    act(() => {
      ctx.heldState.discard("person-mismatch")
    })
    expect(ctx.result.current.unpublish.open).toBe(false)
  })

  it("ignores a completed write when the person changes before settlement", async () => {
    const ctx = setup()
    await openConfirmation(ctx)
    // Resolve at the controller boundary so its own cancellation cannot mask the hook's guard.
    const controller = ctx.result.current.controller
    if (!controller) throw new Error("Expected an API controller")
    const write = vi
      .spyOn(controller, "unpublishRoadmap")
      .mockResolvedValueOnce({
        status: "unpublished",
        replayed: false,
        roadmap: makeRoadmap({
          published: false,
          draftStatus: {
            latestSnapshotId: SNAP_V2,
            publication: null,
            hasUnpublishedChanges: true,
          },
        }),
      })
    act(() => {
      ctx.result.current.unpublish.confirm()
      ctx.heldState.discard("person-mismatch")
    })
    await waitFor(() => {
      expect(ctx.result.current.unpublish.pending).toBe(false)
    })
    expect(write).toHaveBeenCalledOnce()
    expect(ctx.result.current.unpublish.notice).toBeNull()
    const cached = ctx.queryClient.getQueryData<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
    )
    expect(cached?.[0]?.published).toBe(true)
  })

  it("shows a publish-only refusal when edit permission remains", async () => {
    const ctx = setup()
    vi.spyOn(ctx.repository, "listRoadmaps").mockResolvedValue([
      makeRoadmap({ canPublish: false, canEdit: true }),
    ])
    await rejectConfirmation(ctx, new AppError("forbidden", { status: 403 }))
    await waitFor(() => {
      expect(ctx.result.current.unpublish.notice).toEqual({
        kind: "forbidden",
        editLost: false,
      })
    })
  })
})
