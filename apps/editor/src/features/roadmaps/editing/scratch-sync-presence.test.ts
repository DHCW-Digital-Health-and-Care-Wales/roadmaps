import { describe, expect, it } from "vitest"

import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"

import { editRoadmap } from "./pending-changes"
import {
  SCRATCH_TEST_VERSION_1 as VERSION_1,
  SCRATCH_TEST_VERSION_2 as VERSION_2,
  SCRATCH_TEST_TIME_1 as T1,
  loaded,
  written,
} from "./testing/controlled-scratch-repository"
import {
  T2,
  roadmap,
  items,
  setup,
  hydrateAbsent,
  syncTitle,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — unsynced work and confirmed scratch presence", () => {
  it("reports hasUnsyncedWork false during initial GET loading and after 401 when edits are already synced", async () => {
    const ctx = setup()

    // Initial GET .../scratch read on a clean roadmap is not unsynced work.
    const hydrating = ctx.controller.hydrate(roadmap, items)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "loading",
      hasUnsyncedWork: false,
    })
    ctx.double.reads[0]?.control.resolve({ status: "absent" })
    await hydrating

    // Sync an edit to the server scratch.
    await syncTitle(ctx, "Already synced", VERSION_1, T1)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      hasUnsyncedWork: false,
    })

    // A 401 on Refresh when edits are already synced does not mark them unsynced.
    const refreshing = ctx.controller.refresh(roadmap, items)
    await flushMicrotasks()
    ctx.double.reads[1]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await refreshing
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "unauthenticated",
      unsyncedCount: 0,
      hasUnsyncedWork: false,
    })

    // Making a further local edit while expired DOES mark unsynced work.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Edited while expired" }),
    )
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "unauthenticated",
      unsyncedCount: 1,
      hasUnsyncedWork: true,
    })
  })

  it("reports hasUnsyncedWork false on stale-conflict when no unsynced local edits exist", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Synced V1", VERSION_1, T1)

    // Save on already-synced V1 hits 409 from another tab: no unsynced local edits.
    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Other tab V2" } },
        },
      }),
    )
    await saving
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      unsyncedCount: 0,
      hasUnsyncedWork: false,
    })
  })

  it("reports hasUnsyncedWork true on stale-conflict when unsynced local edits exist", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Unsynced Tab B" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Tab A V2" } },
        },
      }),
    )
    await flushMicrotasks()
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      unsyncedCount: 1,
      hasUnsyncedWork: true,
    })
  })

  it("reports 401 from checkPrivateEdits centrally through onUnauthenticated unless detached (STY-218 D4)", async () => {
    const ctx = setup()
    const checking = ctx.controller.checkPrivateEdits(roadmap)
    await flushMicrotasks()
    expect(ctx.double.privateChecks).toHaveLength(1)
    ctx.double.privateChecks[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(checking).rejects.toMatchObject({ kind: "unauthenticated" })
    expect(ctx.onUnauthenticated).toHaveBeenCalledTimes(1)

    const staleCheck = ctx.controller.checkPrivateEdits(roadmap)
    await flushMicrotasks()
    ctx.controller.detach()
    ctx.double.privateChecks[1]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(staleCheck).rejects.toMatchObject({ kind: "unauthenticated" })
    expect(ctx.onUnauthenticated).toHaveBeenCalledTimes(1)
  })

  it("reports confirmed server scratch presence on GET, PUT, undo auto-DELETE, explicit Discard and unreadable Discard only after confirmation (STY-189 D12–D13)", async () => {
    const ctx = setup()

    // Initial hydrate absent -> false (read confirmation).
    await hydrateAbsent(ctx)
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenLastCalledWith(false, {
      origin: "read",
      listRevisionAtStart: 0,
    })
    ctx.onScratchPresenceConfirmed.mockClear()

    // Edit starts PUT -> nothing reported while in flight.
    ctx.store.update(roadmap.id, (current) =>
      editRoadmap(current, roadmap, { title: "Private title" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()

    // PUT confirmed -> true.
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      true,
      { origin: "write" },
    )
    ctx.onScratchPresenceConfirmed.mockClear()

    // Undo back to zero starts auto-DELETE -> NOT cleared while in flight or on failure (D12).
    ctx.store.update(roadmap.id, (current) =>
      editRoadmap(current, roadmap, { title: roadmap.title.en }),
    )
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()
    ctx.double.discards[0]?.control.reject(new AppError("network"))
    await flushMicrotasks()
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()

    // Retry auto-DELETE and confirm -> false.
    void ctx.controller.retry()
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(2)
    ctx.double.discards[1]?.control.resolve({ status: "discarded" })
    await flushMicrotasks()
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      false,
      { origin: "write" },
    )
    ctx.onScratchPresenceConfirmed.mockClear()

    // Confirmed Discard only reports false after server confirmation (D12).
    await syncTitle(ctx, "Second edit", VERSION_2, T2)
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      true,
      { origin: "write" },
    )
    ctx.onScratchPresenceConfirmed.mockClear()

    const discarding = ctx.controller.discard()
    await flushMicrotasks()
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()
    ctx.double.discards[2]?.control.resolve({ status: "discarded" })
    await expect(discarding).resolves.toEqual({ status: "discarded" })
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      false,
      { origin: "write" },
    )
  })

  it("reports true for unreadable scratches until unconditional discard confirms (STY-189 D12)", async () => {
    const ctx = setup()
    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve({ status: "unreadable" })
    await hydrating
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      true,
      { origin: "read", listRevisionAtStart: 0 },
    )
    ctx.onScratchPresenceConfirmed.mockClear()

    const discarding = ctx.controller.discardUnreadable()
    await flushMicrotasks()
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()
    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await expect(discarding).resolves.toEqual({ status: "discarded" })
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      false,
      { origin: "write" },
    )
  })

  it("reports confirmed scratch presence from checkPrivateEdits and ignores late answers after detach or let-go (STY-189 D12–D13)", async () => {
    const ctx = setup()
    const readConfirm = { origin: "read", listRevisionAtStart: 0 } as const

    const p1 = ctx.controller.checkPrivateEdits(roadmap)
    ctx.double.privateChecks[0]?.control.resolve({ status: "present" })
    await expect(p1).resolves.toEqual({ status: "present" })
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenLastCalledWith(
      true,
      readConfirm,
    )

    const p2 = ctx.controller.checkPrivateEdits(roadmap)
    ctx.double.privateChecks[1]?.control.resolve({ status: "unreadable" })
    await expect(p2).resolves.toEqual({ status: "unreadable" })
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenLastCalledWith(
      true,
      readConfirm,
    )

    const p3 = ctx.controller.checkPrivateEdits(roadmap)
    ctx.double.privateChecks[2]?.control.resolve({ status: "absent" })
    await expect(p3).resolves.toEqual({ status: "absent" })
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenLastCalledWith(
      false,
      readConfirm,
    )

    ctx.onScratchPresenceConfirmed.mockClear()
    const p4 = ctx.controller.checkPrivateEdits(roadmap)
    ctx.writeHold.discardTenant("dhcw")
    ctx.double.privateChecks[3]?.control.resolve({ status: "present" })
    await expect(p4).resolves.toEqual({ status: "present" })
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()

    const p5 = ctx.controller.checkPrivateEdits(roadmap)
    ctx.controller.detach()
    ctx.double.privateChecks[4]?.control.resolve({ status: "present" })
    await expect(p5).resolves.toEqual({ status: "present" })
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()
  })

  it("uses saved roadmap.hasScratch on confirmed Save and ignores late PUT answers after detach (STY-189 D13)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Saved edit", VERSION_1, T1)
    ctx.onScratchPresenceConfirmed.mockClear()

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({
      status: "saved",
      public: true,
      replayed: false,
      roadmap: createTestRoadmap(roadmap.id, "Saved edit", {
        canEdit: true,
        hasScratch: false,
      }),
    })
    await saving
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      false,
      { origin: "write" },
    )

    ctx.onScratchPresenceConfirmed.mockClear()
    ctx.store.update(roadmap.id, (current) =>
      editRoadmap(current, roadmap, { title: "Late edit" }),
    )
    await flushMicrotasks()
    ctx.controller.detach()
    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()
  })

  it("ignores an older checkPrivateEdits answer once a newer PUT or DELETE starts or confirms (STY-189 D12–D13)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    ctx.onScratchPresenceConfirmed.mockClear()

    // checkPrivateEdits starts before a local edit's PUT.
    const olderCheck = ctx.controller.checkPrivateEdits(roadmap)
    await flushMicrotasks()
    expect(ctx.double.privateChecks).toHaveLength(1)

    // A local edit starts and confirms PUT -> presence becomes true.
    ctx.store.update(roadmap.id, (current) =>
      editRoadmap(current, roadmap, { title: "Newer private edit" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      true,
      { origin: "write" },
    )
    ctx.onScratchPresenceConfirmed.mockClear()

    // The older checkPrivateEdits now resolves "absent" — must not overwrite true.
    ctx.double.privateChecks[0]?.control.resolve({ status: "absent" })
    await expect(olderCheck).resolves.toEqual({ status: "absent" })
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()

    // checkPrivateEdits starts before an explicit Discard DELETE; the older "present"
    // answer must not restore true after Discard confirms.
    const beforeDiscardCheck = ctx.controller.checkPrivateEdits(roadmap)
    await flushMicrotasks()
    const discarding = ctx.controller.discard()
    await flushMicrotasks()
    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await expect(discarding).resolves.toEqual({ status: "discarded" })
    expect(ctx.onScratchPresenceConfirmed).toHaveBeenCalledExactlyOnceWith(
      false,
      { origin: "write" },
    )
    ctx.onScratchPresenceConfirmed.mockClear()

    ctx.double.privateChecks[1]?.control.resolve({ status: "present" })
    await expect(beforeDiscardCheck).resolves.toEqual({ status: "present" })
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()

    // Also ignored when resolving while a controller write is still in flight.
    const duringWriteCheck = ctx.controller.checkPrivateEdits(roadmap)
    await flushMicrotasks()
    ctx.store.update(roadmap.id, (current) =>
      editRoadmap(current, roadmap, { title: "In-flight edit" }),
    )
    await flushMicrotasks()
    ctx.double.privateChecks[2]?.control.resolve({ status: "absent" })
    await expect(duringWriteCheck).resolves.toEqual({ status: "absent" })
    expect(ctx.onScratchPresenceConfirmed).not.toHaveBeenCalled()
  })
})
