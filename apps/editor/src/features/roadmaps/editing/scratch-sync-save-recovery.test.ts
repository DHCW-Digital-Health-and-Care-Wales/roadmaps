import { describe, expect, it } from "vitest"

import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"

import { createWriteHoldStore } from "../write-hold/write-hold-store"
import { editRoadmap } from "./pending-changes"
import {
  VERSION_1,
  VERSION_2,
  T1,
  loaded,
  written,
  T2,
  roadmap,
  items,
  setup,
  hydrateAbsent,
  syncTitle,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — uncertain Save and post-Refresh recheck", () => {
  it("preserves an undo made after an unconfirmed Save when GET confirms the Save committed (S1)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Saved edit", vision: "Kept" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })

    // User undoes title after unconfirmed Save -> GET .../scratch answers absent.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS Wales App" }),
    )
    await flushMicrotasks()

    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot().staleCacheAfterUnconfirmedSave).toBe(
      true,
    )
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: null,
      changes: {
        ...NO_CHANGES,
        roadmap: { title: { base: "Saved edit", value: "NHS Wales App" } },
      },
    })
  })

  it("returns already-saved and flags staleCacheAfterUnconfirmedSave when a retried Save finds the earlier unconfirmed Save committed", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Saved once", VERSION_1, T1)

    const first = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(first).resolves.toEqual({ status: "unconfirmed" })

    const retrySave = ctx.controller.saveDraft()
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })

    await expect(retrySave).resolves.toEqual({
      status: "already-saved",
      mode: "save-draft",
    })
    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      staleCacheAfterUnconfirmedSave: true,
    })

    // Refresh clears the stale-cache flag once the caller re-reads the roadmap.
    const refreshed = ctx.controller.refresh(roadmap, items)
    ctx.double.reads[2]?.control.resolve({ status: "absent" })
    await refreshed
    expect(ctx.controller.getSnapshot().staleCacheAfterUnconfirmedSave).toBe(
      false,
    )
  })

  it("checks GET .../scratch after an unconfirmed Save: settles sent edits and syncs later edits with expectedVersion: null when absent (no false 1A3)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Saved edit", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })
    await flushMicrotasks()

    // No unattended traffic while idle after unconfirmed Save.
    expect(ctx.double.reads).toHaveLength(1)
    expect(ctx.double.writes).toHaveLength(1)

    // User types a new edit -> controller checks GET .../scratch first.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Typed after Save" }),
    )
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.reads).toHaveLength(2)

    // Server answers absent (Save committed and deleted V1): settles sent title,
    // keeps later vision edit, and writes it with expectedVersion: null.
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: null,
      changes: {
        ...NO_CHANGES,
        roadmap: { vision: { base: "", value: "Typed after Save" } },
      },
    })
    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
      unsyncedCount: 0,
    })
  })

  it("checks GET .../scratch after an unconfirmed Save and keeps expectedVersion when V1 still exists", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Unsaved edit", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "More edits" }),
    )
    await flushMicrotasks()

    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_1,
        updatedAt: T1,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Unsaved edit" } },
        },
      }),
    )
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBe(VERSION_1)
  })

  it("checks GET .../scratch after a 5xx Save failure so a server-committed Save does not cause a false 1A3", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Committed before 500", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.reject(
      new AppError("unknown", { status: 500, retryable: true }),
    )
    await expect(saving).rejects.toMatchObject({ status: 500 })

    // Next edit checks GET .../scratch -> absent -> syncs later edit cleanly.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "After 500" }),
    )
    await flushMicrotasks()

    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: null,
      changes: {
        ...NO_CHANGES,
        roadmap: { vision: { base: "", value: "After 500" } },
      },
    })
  })

  it("resolves discard() as already-saved when an earlier unconfirmed Save is found consumed on the server", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Saved edit", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })

    const discarding = ctx.controller.discard()
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve({ status: "absent" })

    await expect(discarding).resolves.toEqual({ status: "already-saved" })
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot().staleCacheAfterUnconfirmedSave).toBe(
      true,
    )
  })

  it("reports the consumed uncertain Save's mode in already-saved so callers never mistake save for save-and-publish (STY-186 D16)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Saved unpublished", VERSION_1, T1)

    const failedSave = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.reject(
      new AppError("unknown", { status: 502 }),
    )
    await expect(failedSave).rejects.toMatchObject({ status: 502 })

    const retryPublish = ctx.controller.publishWithChanges()
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await expect(retryPublish).resolves.toEqual({
      status: "already-saved",
      mode: "save-draft",
    })
  })

  it("settles a consumed unconfirmed saveDraft on recheckUnconfirmedSave when GET returns absent, keeping post-save edits", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Unconfirmed draft title", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })
    // No premature GET .../scratch before Refresh completes.
    expect(ctx.double.reads).toHaveLength(1)

    const recheck = ctx.controller.recheckUnconfirmedSave(roadmap, items)
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)

    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await recheck

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      staleCacheAfterUnconfirmedSave: false,
    })
    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)
  })

  it("resumes auto-sync after recheckUnconfirmedSave finds the same V1 still stored alongside dirty edits", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Title V1", VERSION_1, T1)

    const saving = ctx.controller.saveDraft({ today: "2026-12-18" })
    await flushMicrotasks()
    // Mark-as-updated-today writes V2 before POST .../save.
    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })

    const recheck = ctx.controller.recheckUnconfirmedSave(roadmap, items)
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: {
            title: { base: "NHS Wales App", value: "Title V1" },
            lastUpdated: { base: "", value: "2026-12-18" },
          },
        },
      }),
    )
    await recheck
    await flushMicrotasks()

    // autoSyncPausedUntilEdit was cleared so the dirty store (without transient lastUpdated)
    // resyncs cleanly against V2 without requiring an unrelated user edit.
    expect(ctx.double.writes).toHaveLength(3)
    expect(ctx.double.writes[2]?.input.expectedVersion).toBe(VERSION_2)
  })

  it("enters 1A3 stale-conflict when recheckUnconfirmedSave finds a newer scratch version while local edits exist", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Title V1", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })

    const recheck = ctx.controller.recheckUnconfirmedSave(roadmap, items)
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Tab B V2" } },
        },
      }),
    )
    await recheck

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "newer-scratch",
      editingHeld: true,
    })
  })

  it("adopts a newer scratch version on recheckUnconfirmedSave when zero local edits exist (zero-edit Mark as updated today)", async () => {
    const zeroEditCtx = setup()
    await hydrateAbsent(zeroEditCtx)
    const zeroSave = zeroEditCtx.controller.saveDraft({ today: "2026-12-18" })
    await flushMicrotasks()
    zeroEditCtx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()
    zeroEditCtx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(zeroSave).resolves.toEqual({ status: "unconfirmed" })

    const zeroRecheck = zeroEditCtx.controller.recheckUnconfirmedSave(
      roadmap,
      items,
    )
    await flushMicrotasks()
    zeroEditCtx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Adopted V2" } },
        },
      }),
    )
    await zeroRecheck
    expect(zeroEditCtx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
    })
    expect(
      zeroEditCtx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.title,
    ).toEqual({ base: "NHS Wales App", value: "Adopted V2" })
  })

  it.each([
    [
      "person-mismatch (discardAll)",
      (w: ReturnType<typeof createWriteHoldStore>) => {
        w.discardAll()
      },
    ],
    [
      "tenant-removed (discardTenant)",
      (w: ReturnType<typeof createWriteHoldStore>) => {
        w.discardTenant("dhcw")
      },
    ],
  ])(
    "sends zero GET .../scratch and detaches on recheckUnconfirmedSave after %s so another person's scratch is never adopted (STY-187 D11)",
    async (_label, letGo) => {
      const ctx = setup()
      await hydrateAbsent(ctx)
      await syncTitle(ctx, "Person A draft", VERSION_1, T1)

      const saving = ctx.controller.saveDraft()
      await flushMicrotasks()
      ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
      await expect(saving).resolves.toEqual({ status: "unconfirmed" })
      const readsBefore = ctx.double.reads.length

      letGo(ctx.writeHold)

      await ctx.controller.recheckUnconfirmedSave(roadmap, items)
      await flushMicrotasks()

      expect(ctx.double.reads).toHaveLength(readsBefore)
      expect(ctx.controller.getSnapshot().phase).toBe("idle")
    },
  )

  it("ignores a late GET .../scratch response during recheckUnconfirmedSave if person-mismatch discards the hold mid-flight (STY-187 D11)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Person A draft", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })

    const recheck = ctx.controller.recheckUnconfirmedSave(roadmap, items)
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)

    // Person B signs in mid-flight; WriteHoldStore discards all holds.
    ctx.writeHold.discardAll()
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: {
            title: { base: "NHS Wales App", value: "Person B private scratch" },
          },
        },
      }),
    )
    await recheck
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot().phase).toBe("idle")
    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.title?.value,
    ).not.toBe("Person B private scratch")
  })

  it("increments snapshot.generation on detach, and consumedUncertainSaves when an unconfirmed save lands (STY-187 D9, D10)", async () => {
    const ctx = setup()
    expect(ctx.controller.getSnapshot().generation).toBe(0)
    expect(ctx.controller.getSnapshot().consumedUncertainSaves).toBe(0)

    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Draft edit", VERSION_1, T1)

    // Unconfirmed save followed by a post-Refresh GET .../scratch returning absent.
    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    // Even if a later edit was made while Save was in flight, consumedUncertainSaves advances.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Later edit" }),
    )
    ctx.double.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
    await expect(saving).resolves.toEqual({ status: "unconfirmed" })

    const recheck = ctx.controller.recheckUnconfirmedSave(roadmap, items)
    await flushMicrotasks()
    ctx.double.reads.at(-1)?.control.resolve({ status: "absent" })
    await recheck
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot().consumedUncertainSaves).toBe(1)

    const beforeDetach = ctx.controller.getSnapshot().generation
    ctx.controller.detach()
    expect(ctx.controller.getSnapshot().generation).toBe(beforeDetach + 1)

    // Detaching again while unattached still advances generation cleanly.
    ctx.controller.detach()
    expect(ctx.controller.getSnapshot().generation).toBe(beforeDetach + 2)
  })

  it("routes Publish-with-changes (Mark-as-updated-today with zero edits) through the controller and verifies GET before deleting the transient scratch on 500 (D16)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    const failingPublish = ctx.controller.publishWithChanges({
      today: "2026-12-18",
    })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.writes[0]?.input).toMatchObject({
      expectedVersion: null,
      baseRevision: 7,
      changes: {
        ...NO_CHANGES,
        roadmap: {
          lastUpdated: { base: "", value: "2026-12-18", overwrite: true },
        },
      },
    })
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    expect(ctx.double.saveAndPublishes).toHaveLength(1)
    expect(ctx.double.saveAndPublishes[0]?.input).toMatchObject({
      scratchVersion: VERSION_1,
    })

    // Save-and-publish fails with 500 -> checks GET .../scratch first to confirm V1 remains.
    ctx.double.saveAndPublishes[0]?.control.reject(
      new AppError("unknown", { status: 500, retryable: true }),
    )
    await expect(failingPublish).rejects.toMatchObject({ status: 500 })
    await flushMicrotasks()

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
    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      unsyncedCount: 0,
    })
  })
})
