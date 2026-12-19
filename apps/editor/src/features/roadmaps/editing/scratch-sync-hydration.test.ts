import { describe, expect, it } from "vitest"

import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"

import { editItem, editRoadmap } from "./pending-changes"
import {
  SCRATCH_TEST_VERSION_1 as VERSION_1,
  SCRATCH_TEST_VERSION_2 as VERSION_2,
  SCRATCH_TEST_TIME_1 as T1,
  loaded,
  written,
} from "./testing/controlled-scratch-repository"
import {
  VERSION_3,
  PENDING_TAG_1,
  TAG_CARERS,
  T2,
  T3,
  roadmap,
  item1,
  item2,
  items,
  setup,
  hydrateAbsent,
  syncTitle,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — hydration, Refresh and Load latest", () => {
  it("hydrates once per tab (deduplicating StrictMode double-invoke) and never calls GET when !canEdit (D14)", async () => {
    const ctx = setup()

    await ctx.controller.hydrate({ ...roadmap, canEdit: false }, items)
    expect(ctx.double.reads).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "idle",
      editingHeld: false,
      version: null,
    })

    const first = ctx.controller.hydrate(roadmap, items)
    const second = ctx.controller.hydrate(roadmap, items)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "loading",
      editingHeld: true,
    })
    expect(ctx.double.reads).toHaveLength(1)

    ctx.double.reads[0]?.control.resolve({ status: "absent" })
    await Promise.all([first, second])

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      editingHeld: false,
      version: null,
    })
  })

  it("applies explicit reconcileRoadmap + reconcileItems after hydration and writes back once when changed (D5, D8, D14)", async () => {
    const ctx = setup()
    const hydratedChanges: RoadmapChanges = {
      ...NO_CHANGES,
      roadmap: {
        // Already converged with `roadmap.title.en` ("NHS Wales App"), so dropped by reconcileRoadmap.
        title: { base: "Old Title", value: "NHS Wales App" },
        vision: { base: "", value: "New vision" },
      },
    }
    const pendingTag: ScratchTag = {
      id: PENDING_TAG_1,
      en: "Outpatients",
      cy: "",
    }
    const resolvedTag: ScratchTag = {
      id: TAG_CARERS,
      en: "Carers",
      cy: "Gofalwyr",
    }

    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve(
      loaded({
        version: VERSION_1,
        baseRevision: 5,
        updatedAt: T1,
        changes: hydratedChanges,
        pendingTags: [pendingTag],
        resolvedTags: [resolvedTag],
        reconciliation: { droppedOrphanCount: 2, changed: true },
      }),
    )
    await flushMicrotasks()

    expect(ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap).toEqual({
      vision: { base: "", value: "New vision" },
    })
    expect(ctx.controller.getSnapshot().droppedOrphanCount).toBe(2)
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.writes[0]?.input).toMatchObject({
      baseRevision: 5,
      expectedVersion: VERSION_1,
      pendingTags: [pendingTag],
      resolvedTags: [resolvedTag],
    })
    expect(ctx.double.writes[0]?.input.changes.roadmap).toEqual({
      vision: { base: "", value: "New vision" },
    })

    ctx.double.writes[0]?.control.resolve(written(VERSION_2, T2))
    await hydrating
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
      baseRevision: 5,
      updatedAt: T2,
      unsyncedCount: 0,
      droppedOrphanCount: 2,
    })

    ctx.controller.dismissDroppedOrphans()
    expect(ctx.controller.getSnapshot().droppedOrphanCount).toBe(0)
  })

  it("writes back with one versioned DELETE when hydration reconciliation leaves zero net edits (D5, D8)", async () => {
    const ctx = setup()
    const convergedOnly: RoadmapChanges = {
      ...NO_CHANGES,
      roadmap: { title: { base: "Old", value: "NHS Wales App" } },
    }

    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve(
      loaded({
        version: VERSION_1,
        baseRevision: 5,
        updatedAt: T1,
        changes: convergedOnly,
        reconciliation: { droppedOrphanCount: 1, changed: true },
      }),
    )
    await flushMicrotasks()

    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)
    expect(ctx.double.writes).toHaveLength(0)
    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.double.discards[0]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })

    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await hydrating
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      baseRevision: null,
      droppedOrphanCount: 1,
      unsyncedCount: 0,
    })
  })

  it("skips write-back on clean hydration when reconciliation changed nothing (D5)", async () => {
    const ctx = setup()
    const cleanChanges: RoadmapChanges = {
      ...NO_CHANGES,
      roadmap: { vision: { base: "", value: "Synced vision" } },
    }

    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve(
      loaded({ version: VERSION_1, updatedAt: T1, changes: cleanChanges }),
    )
    await hydrating
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(0)
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_1,
      unsyncedCount: 0,
      hasUnsyncedWork: false,
    })
  })

  it("refuses Publish or Discard queued behind a Refresh that adopts another tab's newer version (S2)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Tab X v1", VERSION_1, T1)

    const refreshing = ctx.controller.refresh(roadmap, items)
    const queuedPublish = ctx.controller.publishWithChanges()
    const queuedDiscard = ctx.controller.discard()
    await flushMicrotasks()

    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Tab Y v2" } },
        },
      }),
    )
    await refreshing

    await expect(queuedPublish).resolves.toEqual({ status: "version-conflict" })
    await expect(queuedDiscard).resolves.toEqual({ status: "version-conflict" })
    expect(ctx.double.draftSaves).toHaveLength(0)
    expect(ctx.double.discards).toHaveLength(0)
  })

  it("compares versions on More -> Refresh and remount: adopts when clean, enters 1A3 when unsynced edits exist (D12, D14)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Vision A" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    const refreshClean = ctx.controller.refresh(roadmap, items)
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { vision: { base: "", value: "Vision from Tab A" } },
        },
      }),
    )
    await refreshClean

    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.vision?.value,
    ).toBe("Vision from Tab A")
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
      unsyncedCount: 0,
    })

    // Local edit fails PUT (1A2), then Refresh finds VERSION_3 -> enters 1A3 without overwriting.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Local unsynced" }),
    )
    await flushMicrotasks()
    ctx.double.writes[1]?.control.reject(new AppError("network"))
    await flushMicrotasks()
    expect(ctx.controller.getSnapshot().phase).toBe("sync-failed")

    const refreshDirty = ctx.controller.refresh(roadmap, items)
    await flushMicrotasks()
    ctx.double.reads[2]?.control.resolve(
      loaded({
        version: VERSION_3,
        updatedAt: T3,
        changes: {
          ...NO_CHANGES,
          roadmap: { vision: { base: "", value: "Vision 3" } },
        },
      }),
    )
    await refreshDirty

    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.vision?.value,
    ).toBe("Local unsynced")
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "newer-scratch",
      editingHeld: true,
      unsyncedCount: 1,
    })
  })

  it("serialises More -> Refresh behind an in-flight PUT and writes back once when Refresh reconciliation drops all remaining orphan edits (D6, D8, D14)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editItem(c, undefined, item2, 1, { title: "Wearables v2" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    const refreshedItems = [item1]
    ctx.double.setRevision(8)
    const refreshing = ctx.controller.refresh(roadmap, refreshedItems)
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(1)

    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_1,
        updatedAt: T1,
        changes: NO_CHANGES,
        reconciliation: { droppedOrphanCount: 1, changed: true },
      }),
    )
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.double.discards[0]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })
    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await refreshing
    await flushMicrotasks()

    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      droppedOrphanCount: 1,
      unsyncedCount: 0,
    })
  })

  it("holds editing on initial GET failure (500/network) without deleting and recovers on explicit Retry (D2, D4, D12)", async () => {
    const ctx = setup()

    const initial = ctx.controller.hydrate(roadmap, items)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "loading",
      editingHeld: true,
    })

    ctx.double.reads[0]?.control.reject(
      new AppError("unknown", { status: 500, retryable: true }),
    )
    await initial

    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "load-failed",
      editingHeld: true,
      error: "unknown",
    })

    const retrying = ctx.controller.retry()
    expect(ctx.controller.getSnapshot().phase).toBe("loading")
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await retrying

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      editingHeld: false,
      error: null,
    })
  })

  it("handles 409 scratch.version_conflict on PUT and DELETE by checking GET .../scratch (never blindly retrying) and drops local work only on Load latest (D2, D3, D4, D12)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Tab B 1", VERSION_1, T1)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Tab B unsynced" }),
    )
    await flushMicrotasks()
    ctx.double.writes[1]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.reads).toHaveLength(2)

    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "absent",
      editingHeld: true,
      unsyncedCount: 1,
    })
    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.vision?.value,
    ).toBe("Tab B unsynced")

    // Both Save and Discard report version-conflict consistently while in stale-conflict.
    await expect(ctx.controller.saveDraft()).resolves.toEqual({
      status: "version-conflict",
    })
    await expect(ctx.controller.discard()).resolves.toEqual({
      status: "version-conflict",
    })

    const loading = ctx.controller.loadLatest(roadmap, items)
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(3)
    ctx.double.reads[2]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Tab A latest" } },
        },
      }),
    )
    await loading

    expect(ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap).toEqual({
      title: { base: "NHS Wales App", value: "Tab A latest" },
    })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
      editingHeld: false,
      conflictServerState: null,
      unsyncedCount: 0,
    })

    // 409 on confirmed Discard also checks GET .../scratch and enters 1A3.
    const discarding = ctx.controller.discard()
    await flushMicrotasks()
    ctx.double.discards[0]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(4)
    ctx.double.reads[3]?.control.resolve(
      loaded({
        version: VERSION_3,
        updatedAt: T3,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Tab A v3" } },
        },
      }),
    )
    await expect(discarding).resolves.toEqual({ status: "version-conflict" })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "newer-scratch",
      editingHeld: true,
    })
  })

  it("prunes orphan item edits on a dirty same-version Refresh while preserving unrelated local edits made during the GET (S1, D5, D8)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editItem(c, undefined, item1, 0, { title: "Orphaned edit" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    // Co-lead deleted item1; Refresh runs with only item2 remaining while user makes an unrelated local edit.
    const refreshedItems = [item2]
    const refreshing = ctx.controller.refresh(roadmap, refreshedItems)
    await flushMicrotasks()
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Unrelated local edit" }),
    )
    await flushMicrotasks()

    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_1,
        updatedAt: T1,
        changes: NO_CHANGES,
        reconciliation: { droppedOrphanCount: 1, changed: true },
      }),
    )
    await refreshing
    await flushMicrotasks()

    // Write-back PUT drops the orphan item edit and carries only the unrelated local edit.
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBe(VERSION_1)
    expect(ctx.double.writes[1]?.input.changes.items).toEqual([])
    expect(ctx.double.writes[1]?.input.changes.roadmap).toEqual({
      title: { base: "NHS Wales App", value: "Unrelated local edit" },
    })
    expect(ctx.controller.getSnapshot().droppedOrphanCount).toBe(1)
  })

  it("ignores loadLatest outside stale-conflict and refuses any Save queued behind it once in stale-conflict (S2)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Synced", VERSION_1, T1)

    // Calling loadLatest while synced is a no-op and never drops local work.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Unsynced local" }),
    )
    await flushMicrotasks()
    await ctx.controller.loadLatest(roadmap, items)
    expect(ctx.double.reads).toHaveLength(1)
    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.vision?.value,
    ).toBe("Unsynced local")

    // Trigger stale-conflict on the in-flight PUT.
    ctx.double.writes[1]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Other tab" } },
        },
      }),
    )
    await flushMicrotasks()

    // In stale-conflict, loadLatest starts and Save while loading resolves blocked.
    const loading = ctx.controller.loadLatest(roadmap, items)
    await flushMicrotasks()
    const saveWhileLoading = ctx.controller.saveDraft()
    await expect(saveWhileLoading).resolves.toEqual({ status: "blocked" })
    ctx.double.reads[2]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Other tab" } },
        },
      }),
    )
    await loading
    expect(ctx.double.draftSaves).toHaveLength(0)
  })

  it("recovers from 1A6 unreadable hold when Refresh finds the server scratch absent and no local edits exist (STY-186 D11)", async () => {
    const ctx = setup()
    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve({ status: "unreadable" })
    await hydrating
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "unreadable",
      editingHeld: true,
    })

    const refreshing = ctx.controller.refresh(roadmap, items)
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await refreshing

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      editingHeld: false,
      error: null,
    })
  })
})
