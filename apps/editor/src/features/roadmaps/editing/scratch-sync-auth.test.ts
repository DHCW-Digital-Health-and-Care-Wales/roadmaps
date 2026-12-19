import { describe, expect, it } from "vitest"

import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"

import { editRoadmap } from "./pending-changes"
import {
  VERSION_1,
  VERSION_2,
  T1,
  loaded,
  written,
  PERSON_1,
  PERSON_2,
  T2,
  roadmap,
  items,
  setup,
  hydrateAbsent,
  syncTitle,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — session expiry and same-person resume", () => {
  it("holds edits on 401 and auto-resumes versioned PUT only for the same person (resumed 409 enters 1A3) (D10)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Held across 401" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    expect(ctx.onUnauthenticated).toHaveBeenCalledTimes(1)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "unauthenticated",
      unsyncedCount: 1,
      hasUnsyncedWork: true,
    })

    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBeNull()

    ctx.double.writes[1]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)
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

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "newer-scratch",
      editingHeld: true,
    })
  })

  it("auto-resumes a versioned zero-edit DELETE after 401 when the same person returns (D10)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Temporary", VERSION_1, T1)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS Wales App" }),
    )
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(1)
    ctx.double.discards[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()
    expect(ctx.controller.getSnapshot().phase).toBe("unauthenticated")

    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(2)
    expect(ctx.double.discards[1]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })
    ctx.double.discards[1]?.control.resolve({ status: "discarded" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      unsyncedCount: 0,
    })
  })

  it("keeps the pending PUT resume kind if Refresh is called while already unauthenticated (S3)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Pending across refresh" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    await ctx.controller.refresh(roadmap, items)
    expect(ctx.double.reads).toHaveLength(1)

    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)
  })

  it("keeps the 1A3 conflict-check resume kind and editing hold if Refresh is called while already unauthenticated (S2, S3)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "V1", VERSION_1, T1)
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Stale" }),
    )
    await flushMicrotasks()
    ctx.double.writes[1]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()
    ctx.double.reads[1]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    await ctx.controller.refresh(roadmap, items)
    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      editingHeld: true,
    })
    expect(ctx.double.reads).toHaveLength(3)
  })

  it("never auto-resumes an interrupted Save after 401 and checks GET .../scratch before the next PUT on reconnect (D10)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Saved edit", VERSION_1, T1)

    const saveAttempt = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(saveAttempt).rejects.toMatchObject({ kind: "unauthenticated" })
    expect(ctx.controller.getSnapshot().phase).toBe("unauthenticated")

    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(ctx.double.draftSaves).toHaveLength(1)
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.controller.getSnapshot().phase).toBe("synced")

    // Next edit checks GET .../scratch first in case the Save replay's first send committed.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "After 401 replay" }),
    )
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBeNull()
  })

  it("never auto-resumes an interrupted Publish-with-changes after 401 and verifies GET before cleaning up transient lastUpdated (D10, D16)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    const pubAttempt = ctx.controller.publishWithChanges({
      today: "2026-12-18",
    })
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()
    ctx.double.saveAndPublishes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(pubAttempt).rejects.toMatchObject({ kind: "unauthenticated" })

    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(ctx.double.saveAndPublishes).toHaveLength(1)
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_1,
        updatedAt: T1,
        changes: {
          ...NO_CHANGES,
          roadmap: {
            lastUpdated: { base: "", value: "2026-12-18", overwrite: true },
          },
        },
      }),
    )
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.double.discards[0]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })
  })

  it("never auto-resumes an interrupted unconditional 1A6 DELETE after 401, even after Refresh while expired (D10)", async () => {
    const ctx = setup()
    const hyd = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve({ status: "unreadable" })
    await hyd

    const delAttempt = ctx.controller.discardUnreadable()
    await flushMicrotasks()
    ctx.double.discards[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(delAttempt).rejects.toMatchObject({ kind: "unauthenticated" })

    await ctx.controller.refresh(roadmap, items)
    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "unreadable",
      editingHeld: true,
    })
  })

  it("detaches instead of resuming when a different person signs in after 401 (D10)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "P1 edit" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    ctx.controller.resumeForPerson(PERSON_2)
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "idle",
      version: null,
    })
  })

  it("rejects a Discard queued behind a PUT that hits 401 so reconnecting does not wipe edits made while expired (S3)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Before 401" }),
    )
    await flushMicrotasks()
    const queuedDiscard = ctx.controller.discard()
    await flushMicrotasks()

    ctx.double.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(queuedDiscard).rejects.toMatchObject({
      kind: "unauthenticated",
    })

    // User edits while expired; reconnecting syncs the edit instead of wiping it.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Typed while expired" }),
    )
    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.changes.roadmap.vision?.value).toBe(
      "Typed while expired",
    )
  })

  it.each(["stale-conflict", "unreadable"] as const)(
    "preserves the %s editing hold across a 401 during Refresh",
    async (heldPhase) => {
      const ctx = setup()
      if (heldPhase === "stale-conflict") {
        await hydrateAbsent(ctx)
        await syncTitle(ctx, "V1", VERSION_1, T1)
        ctx.store.update(roadmap.id, (c) =>
          editRoadmap(c, roadmap, { vision: "Local" }),
        )
        await flushMicrotasks()
        ctx.double.writes[1]?.control.resolve({ status: "version-conflict" })
        await flushMicrotasks()
        ctx.double.reads[1]?.control.resolve({ status: "absent" })
        await flushMicrotasks()
      } else {
        const init = ctx.controller.hydrate(roadmap, items)
        ctx.double.reads[0]?.control.resolve({ status: "unreadable" })
        await init
      }
      expect(ctx.controller.getSnapshot().phase).toBe(heldPhase)

      const readIndex = ctx.double.reads.length
      const refreshing = ctx.controller.refresh(roadmap, items)
      await flushMicrotasks()
      ctx.double.reads[readIndex]?.control.reject(
        new AppError("unauthenticated", { status: 401 }),
      )
      await refreshing
      ctx.controller.resumeForPerson(PERSON_1)
      await flushMicrotasks()

      expect(ctx.controller.getSnapshot()).toMatchObject({
        phase: heldPhase,
        editingHeld: true,
      })
    },
  )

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
})
