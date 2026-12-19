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
  saved,
  written,
} from "./testing/controlled-scratch-repository"
import {
  PENDING_TAG_1,
  T2,
  roadmap,
  items,
  setup,
  hydrateAbsent,
  syncTitle,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — access loss, detach and stale answers", () => {
  it("enters 1A3 instead of overwriting retained local edits when access is restored over another tab's scratch (S2)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Retained tab-only edit", VERSION_1, T1)

    // Lose access while holding local edits, then edit further in tab-only mode.
    await ctx.controller.syncAccess({ ...roadmap, canEdit: false }, items)
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Tab-only vision" }),
    )
    expect(ctx.controller.getSnapshot().phase).toBe("forbidden")

    // Access is restored while another tab holds VERSION_2 on the server.
    const restored = ctx.controller.syncAccess(
      { ...roadmap, canEdit: true },
      items,
    )
    await flushMicrotasks()
    ctx.double.reads[1]?.control.resolve(
      loaded({
        version: VERSION_2,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { vision: { base: "", value: "Other tab vision" } },
        },
      }),
    )
    await restored

    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.vision?.value,
    ).toBe("Tab-only vision")
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "newer-scratch",
      editingHeld: true,
    })
  })

  it("halts immediately on 403 access loss and canEdit flips (tab-only discard sends zero DELETE) (S5, D4, D14)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Lost access edit" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.reject(
      new AppError("forbidden", { status: 403 }),
    )
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "forbidden",
      version: null,
      unsyncedCount: 1,
      hasUnsyncedWork: true,
    })
    await expect(ctx.controller.saveDraft()).rejects.toMatchObject({
      kind: "forbidden",
    })

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Still tab-only" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    await expect(ctx.controller.discard()).resolves.toEqual({
      status: "discarded",
    })
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)

    // Mid-session canEdit false -> true hydrates again.
    const reHydrate = ctx.controller.syncAccess(
      { ...roadmap, canEdit: true },
      items,
    )
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await reHydrate
    expect(ctx.controller.getSnapshot().phase).toBe("synced")

    // Mid-session canEdit true -> false with edits enters 403 tab-only without GET/DELETE.
    await syncTitle(ctx, "Mid-edit flip", VERSION_1, T1)

    await ctx.controller.syncAccess({ ...roadmap, canEdit: false }, items)
    expect(ctx.double.reads).toHaveLength(2)
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "forbidden",
      version: null,
      unsyncedCount: 1,
    })
  })

  it("halts immediately on 404 retirement and reports consistent not-found outcomes (D4)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Retired" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({ status: "not-found" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot().phase).toBe("not-found")
    await expect(ctx.controller.saveDraft()).resolves.toEqual({
      status: "roadmap-not-found",
    })
    await expect(ctx.controller.discard()).resolves.toEqual({
      status: "not-found",
    })
  })

  it("settles a queued Publish when access is lost with zero local edits so re-granting access never runs it unconfirmed (S3)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    const refreshing = ctx.controller.refresh(roadmap, items)
    const queuedPublish = ctx.controller.publishWithChanges({
      today: "2026-12-18",
    })
    await flushMicrotasks()

    // Access is lost while zero edits are held locally.
    await ctx.controller.syncAccess({ ...roadmap, canEdit: false }, items)
    await refreshing
    await expect(queuedPublish).rejects.toMatchObject({ kind: "forbidden" })

    // Re-granting access hydrates cleanly without firing the earlier Publish.
    const reHydrate = ctx.controller.syncAccess(
      { ...roadmap, canEdit: true },
      items,
    )
    ctx.double.reads.at(-1)?.control.resolve({ status: "absent" })
    await reHydrate
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(0)
    expect(ctx.double.saveAndPublishes).toHaveLength(0)
    expect(ctx.double.draftSaves).toHaveLength(0)
  })

  it("detaches before local discard on lifecycle let-go, sends zero DELETE, and ignores late PUT answers (D15)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "In-flight edit" }),
    )
    await flushMicrotasks()
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Queued behind PUT" }),
    )
    expect(ctx.double.writes).toHaveLength(1)

    // Explicit detach before local discard (as HeldState.discard does).
    ctx.controller.detach()
    ctx.store.discard(roadmap.id)

    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "idle",
      version: null,
      baseRevision: null,
      pendingTags: [],
      resolvedTags: [],
      unsyncedCount: 0,
    })

    ctx.double.writes[0]?.control.resolve(
      written(VERSION_1, T1, {
        pendingTags: [{ id: PENDING_TAG_1, en: "Stale tag", cy: "" }],
      }),
    )
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "idle",
      version: null,
      pendingTags: [],
      resolvedTags: [],
    })
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.discards).toHaveLength(0)
  })

  it.each<[string, (ctx: ReturnType<typeof setup>) => Promise<void>]>([
    [
      "store.discard during an in-flight PUT",
      async (ctx) => {
        ctx.store.update(roadmap.id, (c) =>
          editRoadmap(c, roadmap, { title: "In-flight" }),
        )
        await flushMicrotasks()
        ctx.store.discard(roadmap.id)
        ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
      },
    ],
    [
      "store.discard while synced at V1",
      async (ctx) => {
        await syncTitle(ctx, "Retained scratch", VERSION_1, T1)
        ctx.store.discard(roadmap.id)
      },
    ],
    [
      "store.discardAll while synced at V1",
      async (ctx) => {
        await syncTitle(ctx, "Cleared all", VERSION_1, T1)
        ctx.store.discardAll()
      },
    ],
    [
      "store.removeRoadmap while synced at V1",
      async (ctx) => {
        await syncTitle(ctx, "Removed roadmap", VERSION_1, T1)
        ctx.store.removeRoadmap(roadmap.id)
      },
    ],
  ])(
    "auto-detaches and sends zero DELETE on %s without an explicit detach call (D15)",
    async (_label, trigger) => {
      const ctx = setup()
      await hydrateAbsent(ctx)
      await trigger(ctx)
      await flushMicrotasks()

      expect(ctx.double.discards).toHaveLength(0)
      expect(ctx.controller.getSnapshot()).toMatchObject({
        phase: "idle",
        version: null,
      })
    },
  )

  it("ignores a late rejection from an earlier-generation Save without clobbering a newer Save (S3)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Gen 1 edit", VERSION_1, T1)

    const gen1Save = ctx.controller.saveDraft()
    await flushMicrotasks()
    expect(ctx.double.draftSaves).toHaveLength(1)

    // Access is lost (settling gen 1 Save) and restored in a new generation.
    await ctx.controller.syncAccess({ ...roadmap, canEdit: false }, items)
    await expect(gen1Save).rejects.toMatchObject({ kind: "forbidden" })

    const restored = ctx.controller.syncAccess(
      { ...roadmap, canEdit: true },
      items,
    )
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await restored
    await flushMicrotasks()
    // Retained edit syncs as V2 in generation 2.
    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()

    const gen2Save = ctx.controller.saveDraft()
    await flushMicrotasks()
    expect(ctx.double.draftSaves).toHaveLength(2)

    // Late rejection from gen 1 Save arrives while gen 2 Save is still in flight.
    ctx.double.draftSaves[0]?.control.reject(new AppError("network"))
    await flushMicrotasks()

    const savedRoadmap = saved(roadmap)
    ctx.double.draftSaves[1]?.control.resolve(savedRoadmap)
    await expect(gen2Save).resolves.toEqual(savedRoadmap)
  })

  it("settles a queued Save cleanly as let-go on detach and ignores late PUT rejections (D15)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Before detach" }),
    )
    await flushMicrotasks()
    const savePromise = ctx.controller.saveDraft()
    await flushMicrotasks()

    ctx.controller.detach()
    await expect(savePromise).resolves.toEqual({ status: "let-go" })
    ctx.double.writes[0]?.control.reject(new AppError("network"))
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot().version).toBeNull()
    expect(ctx.double.discards).toHaveLength(0)
  })

  it("ignores late PUT answers when WriteHoldStore marks the tenant let go (D15)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Stamped write" }),
    )
    await flushMicrotasks()
    ctx.writeHold.discardTenant("dhcw")

    ctx.double.writes[0]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot().version).toBeNull()
    expect(ctx.double.discards).toHaveLength(0)
  })

  it.each(["hydrate", "refresh", "syncAccess", "loadLatest"] as const)(
    "refuses a mismatched roadmap in %s so one controller stays bound to its roadmap",
    async (method) => {
      const ctx = setup()
      await hydrateAbsent(ctx)
      const otherRoadmap = createTestRoadmap("productb", "Other Product", {
        itemsLocation: "other-uuid",
        canEdit: true,
      })

      expect(() => ctx.controller[method](otherRoadmap, items)).toThrow(
        /productb/,
      )
      expect(ctx.double.reads).toHaveLength(1)
      expect(ctx.double.writes).toHaveLength(0)
    },
  )

  it("settles discard() immediately on a detached controller without emptying the store on re-attach", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Draft", VERSION_1, T1)

    ctx.controller.detach()
    await expect(ctx.controller.discard()).resolves.toEqual({
      status: "blocked",
    })

    // Re-attaching with a fresh edit must not run any earlier discard.
    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await hydrating
    expect(ctx.double.discards).toHaveLength(0)
    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.title?.value,
    ).toBe("Draft")
  })
})
