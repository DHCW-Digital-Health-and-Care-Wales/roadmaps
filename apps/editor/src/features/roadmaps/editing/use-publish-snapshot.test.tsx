import { act, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { createItemId } from "@/domain/roadmap/item-id"
import { addNewItem } from "@/domain/roadmap/new-item"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { usePendingChangesStore } from "./pending-changes-context"
import { createControlledScratchRepository } from "./testing/controlled-scratch-repository"
import { usePublishSnapshot } from "./use-publish-snapshot"
import { useScratchSyncController } from "./use-scratch-sync"

const SNAP_1 = "0190f1c2-0000-7000-8000-0000000000s1"
const SNAP_2 = "0190f1c2-0000-7000-8000-0000000000s2"
const SNAP_3 = "0190f1c2-0000-7000-8000-0000000000s3"

const defaultSession = createTestApiSession()

const unpublishedRoadmap = createTestRoadmap("producta", "NHS Wales App", {
  published: false,
  canEdit: true,
  canPublish: true,
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  draftStatus: {
    latestSnapshotId: SNAP_1,
    publication: null,
    hasUnpublishedChanges: true,
  },
})

const placedItem = createTestRoadmapItem("Online booking", {
  id: "0190f1c2-0000-7000-8000-0000000000a1",
  placement: "now",
})

function setup({
  roadmap = unpublishedRoadmap,
  items = [placedItem] as readonly RoadmapItem[] | undefined,
  scratchPublishHeld = false,
}: {
  roadmap?: Roadmap
  items?: readonly RoadmapItem[] | undefined
  scratchPublishHeld?: boolean
} = {}) {
  let currentRoadmap = roadmap
  let currentItems = items
  let held = scratchPublishHeld
  const scratchDouble = createControlledScratchRepository(5)
  const repository = createInMemoryRoadmapRepository([currentRoadmap])
  const setPublishedSpy = vi.spyOn(repository, "setRoadmapPublished")

  const rendered = renderHookWithProviders(
    () => ({
      publishSnapshot: usePublishSnapshot(currentRoadmap, currentItems, {
        scratchPublishHeld: held,
      }),
      store: usePendingChangesStore(),
      controller: useScratchSyncController(currentRoadmap.id),
    }),
    {
      authMode: "api",
      authState: apiConnected(defaultSession),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      scope: () => "dhcw",
    },
  )

  return {
    ...rendered,
    scratchDouble,
    repository,
    setPublishedSpy,
    setRoadmap: (next: Roadmap) => {
      currentRoadmap = next
      rendered.rerender()
    },
    setItems: (next: readonly RoadmapItem[] | undefined) => {
      currentItems = next
      rendered.rerender()
    },
    setScratchPublishHeld: (next: boolean) => {
      held = next
      rendered.rerender()
    },
  }
}

describe("usePublishSnapshot (STY-187 S6, D4, D8–D9)", () => {
  it("publishes an unpublished roadmap's latest snapshot via controller.publishSnapshot with zero scratch/tag writes and keeps private edits intact", async () => {
    const { result, scratchDouble, setPublishedSpy, queryClient } = setup()
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
      unpublishedRoadmap,
    ])
    act(() => {
      result.current.store.update(unpublishedRoadmap.id, () => ({
        ...NO_CHANGES,
        roadmap: { title: { base: "NHS Wales App", value: "Private title" } },
      }))
      result.current.store.showNotice(unpublishedRoadmap.id, {
        kind: "published",
        action: "draft",
        pinnedPublish: {
          snapshotId: SNAP_1,
          expectedPublishedSnapshotId: null,
        },
      })
    })

    act(() => {
      result.current.publishSnapshot.askUnpublished()
    })
    expect(result.current.publishSnapshot.open).toBe(true)
    expect(result.current.publishSnapshot.asked).toEqual({
      source: "unpublished",
      snapshotId: SNAP_1,
      expectedPublishedSnapshotId: null,
      draftMovedAhead: false,
      noItems: false,
      privateEditCount: 1,
      canSaveDraftFirst: true,
    })

    act(() => {
      result.current.publishSnapshot.confirm()
    })
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    expect(scratchDouble.publishSnapshots[0]?.input).toEqual({
      snapshotId: SNAP_1,
      expectedPublishedSnapshotId: null,
    })
    expect(scratchDouble.writes).toHaveLength(0)
    expect(scratchDouble.draftSaves).toHaveLength(0)
    expect(scratchDouble.tagResolutions).toHaveLength(0)
    expect(setPublishedSpy).not.toHaveBeenCalled()

    const publishedRoadmap: Roadmap = {
      ...unpublishedRoadmap,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: {
          snapshotId: SNAP_1,
          publishedAt: "2026-12-18T12:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    }
    await act(async () => {
      scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "published",
        roadmap: publishedRoadmap,
        replayed: false,
      })
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(result.current.publishSnapshot.open).toBe(false)
      expect(result.current.publishSnapshot.notice).toEqual({
        kind: "published",
      })
    })
    // Private edits stay untouched; post-save 2C2 notice is cleared.
    expect(
      result.current.store.getSnapshot().changes.has(unpublishedRoadmap.id),
    ).toBe(true)
    expect(
      result.current.store.getSnapshot().notices.has(unpublishedRoadmap.id),
    ).toBe(false)
  })

  it("never refreshes pinned expectedPublishedSnapshotId from cache and flags draftMovedAhead when latestSnapshotId advances (D8, D9)", async () => {
    const initial: Roadmap = {
      ...unpublishedRoadmap,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_2,
        publication: {
          snapshotId: SNAP_1,
          publishedAt: "2026-12-10T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    const { result, scratchDouble, setRoadmap } = setup({ roadmap: initial })

    act(() => {
      result.current.publishSnapshot.askPinned({
        snapshotId: SNAP_2,
        expectedPublishedSnapshotId: SNAP_1,
      })
    })
    expect(result.current.publishSnapshot.asked?.draftMovedAhead).toBe(false)

    // Co-lead saves SNAP_3 and publishes SNAP_3 while the confirmation dialog is open.
    const coLeadPublished: Roadmap = {
      ...initial,
      draftStatus: {
        latestSnapshotId: SNAP_3,
        publication: {
          snapshotId: SNAP_3,
          publishedAt: "2026-12-18T12:05:00Z",
        },
        hasUnpublishedChanges: false,
      },
    }
    setRoadmap(coLeadPublished)
    expect(result.current.publishSnapshot.asked?.draftMovedAhead).toBe(true)
    expect(result.current.publishSnapshot.asked?.noItems).toBe(false)

    // Confirming still sends the frozen expectedPublishedSnapshotId (SNAP_1), tripping 409.
    act(() => {
      result.current.publishSnapshot.confirm()
    })
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    expect(scratchDouble.publishSnapshots[0]?.input).toEqual({
      snapshotId: SNAP_2,
      expectedPublishedSnapshotId: SNAP_1,
    })

    await act(async () => {
      scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "changed",
        roadmap: coLeadPublished,
      })
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.publishSnapshot.notice).toEqual({ kind: "changed" })
    })
  })

  it("computes noItems strictly from saved items without counting private new items (D8)", () => {
    const { result } = setup({ items: [] })
    act(() => {
      result.current.store.update(unpublishedRoadmap.id, (changes) =>
        addNewItem(
          changes,
          { title: "Private only", placement: "now" },
          [],
          createItemId,
        ),
      )
    })

    act(() => {
      result.current.publishSnapshot.askUnpublished()
    })
    expect(result.current.publishSnapshot.asked?.noItems).toBe(true)
    expect(result.current.publishSnapshot.asked?.privateEditCount).toBe(1)
  })

  it("handles snapshot-unreadable, unconfirmed (WriteHold), 403 access recheck, and clears notice on controller detach (D9)", async () => {
    const { result, scratchDouble, heldState, queryClient, authClient } =
      setup()
    const assignmentsKey = assignmentKeysFor("dhcw")
    queryClient.setQueryData(assignmentsKey, {
      assignments: [],
      assignableMembers: [],
    })

    // 1. snapshot-unreadable
    act(() => {
      result.current.publishSnapshot.askUnpublished()
    })
    act(() => {
      result.current.publishSnapshot.confirm()
    })
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "snapshot-unreadable",
      })
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.publishSnapshot.notice).toEqual({
        kind: "snapshot-unreadable",
      })
    })

    // Controller detach clears notice immediately (D9).
    act(() => {
      result.current.controller?.detach()
    })
    expect(result.current.publishSnapshot.notice).toBeNull()

    // 2. unconfirmed -> WriteHold with "published" label.
    act(() => {
      result.current.publishSnapshot.askUnpublished()
    })
    act(() => {
      result.current.publishSnapshot.confirm()
    })
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(2)
    })
    await act(async () => {
      scratchDouble.publishSnapshots[1]?.control.resolve({
        status: "unconfirmed",
      })
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
        write: "published",
        landed: false,
      })
    })
    expect(result.current.publishSnapshot.notice).toBeNull()

    // 3. 403 -> runs access recheck + shows forbidden notice without disturbing scratch.
    act(() => {
      result.current.publishSnapshot.askUnpublished()
    })
    act(() => {
      result.current.publishSnapshot.confirm()
    })
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(3)
    })
    await act(async () => {
      scratchDouble.publishSnapshots[2]?.control.reject(
        new AppError("forbidden"),
      )
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.publishSnapshot.notice).toEqual({
        kind: "failed",
        error: "forbidden",
      })
    })
    expect(queryClient.getQueryState(assignmentsKey)?.isInvalidated).toBe(true)
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalledOnce()

    // A same-session access-loss detach after 403 keeps the forbidden notice visible,
    // while a person-mismatch let-go clears it.
    await act(async () => {
      await result.current.controller?.syncAccess(
        {
          ...unpublishedRoadmap,
          canEdit: false,
          canPublish: false,
        },
        [placedItem],
      )
    })
    expect(result.current.publishSnapshot.notice).toEqual({
      kind: "failed",
      error: "forbidden",
    })
    act(() => {
      heldState.discard("person-mismatch")
    })
    expect(result.current.publishSnapshot.notice).toBeNull()
  })

  it("marks headerTrigger unavailable when published or without canPublish, and never opens without canPublish", () => {
    const published = setup({
      roadmap: { ...unpublishedRoadmap, published: true },
    })
    expect(published.result.current.publishSnapshot.available).toBe(false)
    expect(
      published.result.current.publishSnapshot.headerTrigger.available,
    ).toBe(false)

    const { result } = setup({
      roadmap: { ...unpublishedRoadmap, canPublish: false },
    })
    expect(result.current.publishSnapshot.available).toBe(false)
    expect(result.current.publishSnapshot.headerTrigger.available).toBe(false)
    act(() => {
      result.current.publishSnapshot.askUnpublished()
      result.current.publishSnapshot.askPinned({
        snapshotId: SNAP_1,
        expectedPublishedSnapshotId: null,
      })
    })
    expect(result.current.publishSnapshot.open).toBe(false)
  })
})
