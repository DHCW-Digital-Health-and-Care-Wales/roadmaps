import { describe, expect, it } from "vitest"

import { undoRemoval } from "@/domain/roadmap/item-removal"
import {
  type ItemChanges,
  type ItemRemoval,
  NO_CHANGES,
} from "@/domain/roadmap/roadmap-changes"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"

import { editRoadmap } from "./pending-changes"
import {
  SCRATCH_TEST_VERSION_1 as VERSION_1,
  SCRATCH_TEST_VERSION_2 as VERSION_2,
  SCRATCH_TEST_TIME_1 as T1,
  loaded,
  saved,
  written,
} from "./testing/controlled-scratch-repository"
import {
  T2,
  roadmap,
  item2,
  items,
  setup,
  hydrateAbsent,
  syncTitle,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — single writer, auto-sync and Discard", () => {
  it("serialises edits one request at a time, coalesces overlapping edits and hands returned versions forward (D6)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS App 1" }),
    )
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.writes[0]?.input.expectedVersion).toBeNull()
    expect(ctx.double.writes[0]?.input.baseRevision).toBe(7)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "syncing",
      hasUnsyncedWork: true,
    })

    // Two edits while PUT #1 is in flight coalesce into one PUT #2.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS App 2" }),
    )
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Better care" }),
    )
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.maxInFlight()).toBe(1)

    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBe(VERSION_1)
    expect(ctx.double.writes[1]?.input.changes.roadmap).toEqual({
      title: { base: "NHS Wales App", value: "NHS App 2" },
      vision: { base: "", value: "Better care" },
    })

    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.maxInFlight()).toBe(1)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
      updatedAt: T2,
      unsyncedCount: 0,
      hasUnsyncedWork: false,
    })
  })

  it("auto-deletes via versioned DELETE when user edit/undo drops net edits to zero (idle and mid-PUT) (D5, D15)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Case 1: undo while idle after PUT #1 settles.
    await syncTitle(ctx, "Temporary title", VERSION_1, T1)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS Wales App" }),
    )
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.double.discards[0]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })
    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      unsyncedCount: 0,
    })

    // Case 2: undo while PUT #2 is in flight -> waits for PUT #2, then sends DELETE with VERSION_2.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Draft vision" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)

    ctx.store.update(roadmap.id, (c) => editRoadmap(c, roadmap, { vision: "" }))
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(1)

    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(2)
    expect(ctx.double.discards[1]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_2,
    })
    ctx.double.discards[1]?.control.resolve({ status: "discarded" })
    await flushMicrotasks()
    expect(ctx.controller.getSnapshot().version).toBeNull()
  })

  it("waits for an in-flight PUT to settle before sending confirmed Discard DELETE with the returned version (D6)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Edit to discard" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    const discarding = ctx.controller.discard()
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(0)

    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.double.discards[0]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })
    expect(ctx.double.maxInFlight()).toBe(1)

    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await expect(discarding).resolves.toEqual({ status: "discarded" })

    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      unsyncedCount: 0,
    })
  })

  it("preserves FIFO order when Save then Discard are queued behind a PUT, never recreating discarded edits (S1)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Edit 1" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    const savePromise = ctx.controller.saveDraft()
    const discardPromise = ctx.controller.discard()
    await flushMicrotasks()

    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    // Save runs first in submission order, not overtaken by Discard.
    expect(ctx.double.draftSaves).toHaveLength(1)
    expect(ctx.double.discards).toHaveLength(0)

    const savedRoadmap = saved(roadmap)
    ctx.double.draftSaves[0]?.control.resolve(savedRoadmap)
    await expect(savePromise).resolves.toEqual(savedRoadmap)
    await expect(discardPromise).resolves.toEqual({ status: "discarded" })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)
  })

  it("captures Save edits at execution time so Discard followed by Save never recreates discarded edits (S1)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "To be discarded" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    const discardPromise = ctx.controller.discard()
    const savePromise = ctx.controller.saveDraft()
    await flushMicrotasks()

    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    // Discard runs first and deletes VERSION_1.
    expect(ctx.double.discards).toHaveLength(1)
    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await expect(discardPromise).resolves.toEqual({ status: "discarded" })

    // Queued Save sees empty store and does not recreate a scratch.
    await expect(savePromise).resolves.toEqual({ status: "blocked" })
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.draftSaves).toHaveLength(0)
  })

  it("pauses in 1A2 on network/5xx with accurate unsyncedCount (including undo), never auto-retries, and resumes only on Retry (D10, D11)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS App", vision: "V1" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS Wales App" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)
    ctx.double.writes[1]?.control.reject(new AppError("network"))
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "sync-failed",
      error: "network",
      editingHeld: false,
      unsyncedCount: 1,
      hasUnsyncedWork: true,
    })

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { statusLabel: "Live" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.controller.getSnapshot().unsyncedCount).toBe(2)

    const retrying = ctx.controller.retry()
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(3)
    expect(ctx.double.writes[2]?.input.expectedVersion).toBe(VERSION_1)
    ctx.double.writes[2]?.control.resolve(written(VERSION_2, T2))
    await retrying
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
      unsyncedCount: 0,
      error: null,
    })
  })

  it("supports calling destructured retry unbound after a failed confirmed Discard without throwing", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "To discard", VERSION_1, T1)

    const failing = ctx.controller.discard()
    await flushMicrotasks()
    ctx.double.discards[0]?.control.reject(new AppError("network"))
    await expect(failing).rejects.toMatchObject({ kind: "network" })
    expect(ctx.controller.getSnapshot().phase).toBe("sync-failed")

    const { retry } = ctx.controller
    const retried = retry()
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(2)
    ctx.double.discards[1]?.control.resolve({ status: "discarded" })
    await retried

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
    })
  })

  it("treats 400/413/422 invalid outcome as non-retryable sync-invalid (Retry is a no-op; editing recovers) (D10)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Too long" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({ status: "invalid" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "sync-invalid",
      unsyncedCount: 1,
      hasUnsyncedWork: true,
    })

    // Save in sync-invalid returns invalid consistently at call time.
    await expect(ctx.controller.saveDraft()).resolves.toEqual({
      status: "invalid",
    })

    await ctx.controller.retry()
    expect(ctx.double.writes).toHaveLength(1)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Short title" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)
    ctx.double.writes[1]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_1,
      unsyncedCount: 0,
    })
  })

  it("exposes 1A6 unreadable hold on 409 scratch.unreadable, refuses ordinary discard, and deletes only on explicit discardUnreadable (D2, D4, D11, D12)", async () => {
    const ctx = setup()

    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve({ status: "unreadable" })
    await hydrating

    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "unreadable",
      editingHeld: true,
    })

    await expect(ctx.controller.saveDraft()).resolves.toEqual({
      status: "unreadable",
    })
    await expect(ctx.controller.discard()).resolves.toEqual({
      status: "blocked",
    })
    expect(ctx.double.discards).toHaveLength(0)

    const recovering = ctx.controller.discardUnreadable()
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.double.discards[0]?.guard).toEqual({ mode: "unconditional" })

    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await expect(recovering).resolves.toEqual({ status: "discarded" })

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      editingHeld: false,
      version: null,
    })
  })

  it("does not replay a failed confirmed Discard on Retry after the user makes a new edit (D10)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Initial draft", VERSION_1, T1)

    const discarding = ctx.controller.discard()
    await flushMicrotasks()
    ctx.double.discards[0]?.control.reject(new AppError("network"))
    await expect(discarding).rejects.toMatchObject({ kind: "network" })
    expect(ctx.controller.getSnapshot().phase).toBe("sync-failed")

    // User keeps editing after the failed discard, then clicks Retry.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Keep this new edit" }),
    )
    await flushMicrotasks()

    await ctx.controller.retry()
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.changes.roadmap.vision?.value).toBe(
      "Keep this new edit",
    )
    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.vision?.value,
    ).toBe("Keep this new edit")
  })

  it("handles Undo removal restoring dormant edits without losing synced dormant state", async () => {
    const ctx = setup()
    const dormant: ItemChanges = {
      item: item2,
      position: 1,
      fields: { title: { base: "Wearables", value: "Wearable devices" } },
    }
    const removal: ItemRemoval = { item: item2, position: 1 }

    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve(
      loaded({
        version: VERSION_1,
        updatedAt: T1,
        changes: { ...NO_CHANGES, items: [dormant], removals: [removal] },
      }),
    )
    await hydrating

    ctx.store.update(roadmap.id, (c) => undoRemoval(c, removal))
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.writes[0]?.input).toMatchObject({
      expectedVersion: VERSION_1,
      changes: { ...NO_CHANGES, items: [dormant], removals: [] },
    })
  })
})
