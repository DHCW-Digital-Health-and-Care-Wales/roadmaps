import { describe, expect, it, vi } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import { JOIN_READ } from "../hooks/roadmap-queries"
import { NO_EDITING_HOLD } from "./editing-hold-context"
import {
  deriveEditingHold,
  type LifecycleSyncInput,
  nextLifecycleSync,
  readFreshRoadmap,
  syncWithController,
} from "./roadmap-scratch-sync-lifecycle"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"

const BASE_INPUT: LifecycleSyncInput = {
  started: false,
  prevCanEdit: null,
  canEdit: true,
  needsFreshRead: false,
  listFetching: false,
  itemsFetching: false,
  readFailed: false,
  phase: "idle",
}

const ROADMAP = createTestRoadmap("producta", "NHS Wales App", {
  canEdit: true,
})
const ITEMS = [createTestRoadmapItem("Book GP appointments")]

function stubController(
  phase: ScratchSyncSnapshot["phase"] = "idle",
): ScratchSyncController {
  return {
    getSnapshot: () => ({ phase }) as ScratchSyncSnapshot,
    hydrate: vi.fn<ScratchSyncController["hydrate"]>(() => Promise.resolve()),
    refresh: vi.fn<ScratchSyncController["refresh"]>(() => Promise.resolve()),
    syncAccess: vi.fn<ScratchSyncController["syncAccess"]>(() =>
      Promise.resolve(),
    ),
  } as unknown as ScratchSyncController
}

describe("nextLifecycleSync", () => {
  it.each<
    [string, Partial<LifecycleSyncInput>, ReturnType<typeof nextLifecycleSync>]
  >([
    [
      "waits while read-only list read is still fetching on initial mount",
      { canEdit: false, listFetching: true },
      { kind: "none" },
    ],
    [
      "syncs access immediately on read-only mount once list settles",
      { canEdit: false, needsFreshRead: true },
      {
        kind: "direct",
        step: "access",
        markStarted: true,
        nextPrevCanEdit: false,
      },
    ],
    [
      "runs fresh-read hydrate on cached editable remount",
      { canEdit: true, needsFreshRead: true },
      { kind: "fresh-read", step: "hydrate", nextPrevCanEdit: true },
    ],
    [
      "pauses cached-remount fresh read after failure until a fetch restarts",
      { canEdit: true, needsFreshRead: true, readFailed: true },
      { kind: "none" },
    ],
    [
      "retries cached-remount fresh read when a refetch is in flight",
      {
        canEdit: true,
        needsFreshRead: true,
        readFailed: true,
        itemsFetching: true,
      },
      { kind: "fresh-read", step: "hydrate", nextPrevCanEdit: true },
    ],
    [
      "waits on uncached editable mount while queries are fetching or failed",
      { canEdit: true, itemsFetching: true },
      { kind: "none" },
    ],
    [
      "hydrates directly on uncached editable mount once reads settle",
      { canEdit: true },
      {
        kind: "direct",
        step: "hydrate",
        markStarted: true,
        nextPrevCanEdit: true,
      },
    ],
    [
      "runs fresh-read access sync when canEdit flips true with a cached remount hold",
      {
        started: true,
        prevCanEdit: false,
        canEdit: true,
        needsFreshRead: true,
        readFailed: true,
      },
      { kind: "fresh-read", step: "access", nextPrevCanEdit: true },
    ],
    [
      "runs direct access sync when canEdit flips false mid-session",
      { started: true, prevCanEdit: true, canEdit: false },
      {
        kind: "direct",
        step: "access",
        markStarted: false,
        nextPrevCanEdit: false,
      },
    ],
    [
      "pauses pending post-start fresh read after failure until a fetch restarts",
      {
        started: true,
        prevCanEdit: true,
        canEdit: true,
        needsFreshRead: true,
        readFailed: true,
      },
      { kind: "none" },
    ],
    [
      "continues pending post-start fresh read when no failure blocks it",
      {
        started: true,
        prevCanEdit: true,
        canEdit: true,
        needsFreshRead: true,
      },
      { kind: "fresh-read", step: "access" },
    ],
    [
      "re-hydrates after external detach returns controller to idle",
      {
        started: true,
        prevCanEdit: true,
        canEdit: true,
        phase: "idle",
      },
      { kind: "direct", step: "hydrate", markStarted: false },
    ],
    [
      "does nothing once started and synced",
      {
        started: true,
        prevCanEdit: true,
        canEdit: true,
        phase: "synced",
      },
      { kind: "none" },
    ],
  ])("%s", (_label, patch, expected) => {
    expect(nextLifecycleSync({ ...BASE_INPUT, ...patch })).toEqual(expected)
  })
})

describe("readFreshRoadmap", () => {
  it("joins list and items refetches and returns fresh data when both succeed", async () => {
    const refetchList = vi.fn(() =>
      Promise.resolve({ isError: false, data: ROADMAP }),
    )
    const refetchItems = vi.fn(() =>
      Promise.resolve({ isError: false, data: [...ITEMS] }),
    )

    await expect(readFreshRoadmap(refetchList, refetchItems)).resolves.toEqual({
      roadmap: ROADMAP,
      items: ITEMS,
    })
    expect(refetchList).toHaveBeenCalledWith(JOIN_READ)
    expect(refetchItems).toHaveBeenCalledWith(JOIN_READ)
  })

  it.each([
    [
      "list refetch fails",
      { isError: true, data: ROADMAP },
      { isError: false, data: [...ITEMS] },
    ],
    [
      "items refetch fails",
      { isError: false, data: ROADMAP },
      { isError: true, data: [...ITEMS] },
    ],
    [
      "roadmap is missing",
      { isError: false, data: null },
      { isError: false, data: [...ITEMS] },
    ],
  ])("returns null when %s", async (_label, listResult, itemsResult) => {
    await expect(
      readFreshRoadmap(
        () => Promise.resolve(listResult),
        () => Promise.resolve(itemsResult),
      ),
    ).resolves.toBeNull()
  })
})

describe("syncWithController", () => {
  it("routes access, read-only roadmaps and forbidden phase through syncAccess", async () => {
    const accessCtrl = stubController("synced")
    await syncWithController(accessCtrl, ROADMAP, ITEMS, "access")
    expect(accessCtrl.syncAccess).toHaveBeenCalledWith(ROADMAP, ITEMS)

    const readOnlyCtrl = stubController("synced")
    const readOnly = { ...ROADMAP, canEdit: false }
    await syncWithController(readOnlyCtrl, readOnly, ITEMS, "hydrate")
    expect(readOnlyCtrl.syncAccess).toHaveBeenCalledWith(readOnly, ITEMS)

    const forbiddenCtrl = stubController("forbidden")
    await syncWithController(forbiddenCtrl, ROADMAP, ITEMS, "refresh")
    expect(forbiddenCtrl.syncAccess).toHaveBeenCalledWith(ROADMAP, ITEMS)
  })

  it("routes hydrate and refresh to the matching controller method when editable", async () => {
    const ctrl = stubController("synced")
    await syncWithController(ctrl, ROADMAP, ITEMS, "hydrate")
    expect(ctrl.hydrate).toHaveBeenCalledWith(ROADMAP, ITEMS)

    await syncWithController(ctrl, ROADMAP, ITEMS, "refresh")
    expect(ctrl.refresh).toHaveBeenCalledWith(ROADMAP, ITEMS)
  })
})

describe("deriveEditingHold", () => {
  const ctrl = stubController("synced")
  const snap = (phase: ScratchSyncSnapshot["phase"]) =>
    ({ phase }) as ScratchSyncSnapshot

  it("returns no hold without controller, snapshot or edit rights", () => {
    expect(deriveEditingHold(null, snap("loading"), true, true, false)).toEqual(
      NO_EDITING_HOLD,
    )
    expect(deriveEditingHold(ctrl, null, true, true, false)).toEqual(
      NO_EDITING_HOLD,
    )
    expect(
      deriveEditingHold(ctrl, snap("loading"), false, true, false),
    ).toEqual(NO_EDITING_HOLD)
  })

  it("holds as loading or load-failed while awaiting a fresh remount read", () => {
    expect(deriveEditingHold(ctrl, snap("synced"), true, true, false)).toEqual({
      held: true,
      reason: "loading",
    })
    expect(deriveEditingHold(ctrl, snap("synced"), true, true, true)).toEqual({
      held: true,
      reason: "load-failed",
    })
  })

  it("delegates to snapshot phase hold once fresh read is satisfied", () => {
    expect(deriveEditingHold(ctrl, snap("synced"), true, false, false)).toEqual(
      NO_EDITING_HOLD,
    )
    expect(
      deriveEditingHold(ctrl, snap("stale-conflict"), true, false, false),
    ).toEqual({
      held: true,
      reason: "stale-conflict",
    })
  })
})
