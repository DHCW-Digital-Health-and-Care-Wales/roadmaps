import { describe, expect, it } from "vitest"

import { addNewItem } from "@/domain/roadmap/new-item"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { deferred, flushMicrotasks } from "@/test/deferred"

import { editItem, editRoadmap } from "./pending-changes"
import {
  VERSION_1,
  VERSION_2,
  T1,
  loaded,
  saved,
  written,
  VERSION_3,
  PENDING_TAG_1,
  EXISTING_TAG_ID,
  NEW_ITEM_ID,
  T2,
  T3,
  roadmap,
  item1,
  items,
  setup,
  hydrateAbsent,
  syncTitle,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — Save, Save and publish, and undo settlement", () => {
  const SNAPSHOT_2 = "0190f1c2-0000-7000-8000-000000000092"

  it("rebases an undo made during an in-flight Save so the undo syncs as a new scratch (S1)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Edit roadmap title, item1 title, and add a new item; sync V1.
    ctx.store.update(roadmap.id, (c) => {
      let next = editRoadmap(c, roadmap, { title: "Saved Title" })
      next = editItem(next, undefined, item1, 0, { title: "Saved Booking" })
      return addNewItem(
        next,
        { title: "Saved New Card", placement: "now" },
        items,
        () => NEW_ITEM_ID,
      )
    })
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    expect(ctx.double.draftSaves).toHaveLength(1)

    // While Save is in flight, user undoes all three edits back to their original values.
    ctx.store.update(roadmap.id, (c) => {
      let next = editRoadmap(c, roadmap, { title: "NHS Wales App" })
      next = editItem(next, next.items[0], item1, 0, {
        title: "Online booking",
      })
      return { ...next, newItems: [] }
    })
    await flushMicrotasks()

    const savedRoadmap = saved(roadmap)
    ctx.double.draftSaves[0]?.control.resolve(savedRoadmap)
    await expect(saving).resolves.toEqual(savedRoadmap)
    await flushMicrotasks()

    // Reverse edits and removal of the created new item sync with expectedVersion: null.
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBeNull()
    expect(ctx.double.writes[1]?.input.changes.roadmap).toEqual({
      title: { base: "Saved Title", value: "NHS Wales App" },
    })
    expect(ctx.double.writes[1]?.input.changes.items[0]?.fields).toEqual({
      title: { base: "Saved Booking", value: "Online booking" },
    })
    expect(
      ctx.double.writes[1]?.input.changes.removals.map(({ item }) => item.id),
    ).toEqual([NEW_ITEM_ID])
  })

  it("never reverts a converged Save when afterSaved read-back ran without intervening user edits", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Saved Title", VERSION_1, T1)

    const saving = ctx.controller.saveDraft({
      afterSaved: () => {
        // Simulate reconcileOnRead converging the store before settlement.
        ctx.store.update(roadmap.id, () => NO_CHANGES, { source: "reconcile" })
        return Promise.resolve({ settleNow: true, items })
      },
    })
    await flushMicrotasks()
    const savedRoadmap = saved(roadmap)
    ctx.double.draftSaves[0]?.control.resolve(savedRoadmap)
    await expect(saving).resolves.toEqual(savedRoadmap)
    await flushMicrotasks()

    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)
    expect(ctx.double.writes).toHaveLength(1)
  })

  it("rebases an undo made while afterSaved is awaiting read-back without reverting untouched converged fields (S1)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Saved Title", vision: "Saved Vision" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    const readBack = deferred<{ readonly settleNow: true }>()
    const saving = ctx.controller.saveDraft({
      afterSaved: () => readBack.promise,
    })
    await flushMicrotasks()
    const savedRoadmap = saved(roadmap)
    ctx.double.draftSaves[0]?.control.resolve(savedRoadmap)
    await flushMicrotasks()

    // User undoes title while afterSaved is still awaiting read-back; read-back then converges vision.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS Wales App" }),
    )
    ctx.store.update(roadmap.id, (c) => ({ ...c, roadmap: {} }), {
      source: "reconcile",
    })
    readBack.resolve({ settleNow: true })

    await expect(saving).resolves.toEqual(savedRoadmap)
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: null,
      changes: {
        ...NO_CHANGES,
        roadmap: { title: { base: "Saved Title", value: "NHS Wales App" } },
      },
    })
  })

  it("auto-resyncs cleanly when a refused Save carried lastUpdated: { overwrite: true } (D9, D16)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "NHS App", VERSION_1, T1)

    const refusedSave = ctx.controller.saveDraft({ today: "2026-12-18" })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.changes.roadmap.lastUpdated).toEqual({
      base: "",
      value: "2026-12-18",
      overwrite: true,
    })
    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()

    ctx.double.draftSaves[0]?.control.resolve({
      status: "refused",
      conflicts: [
        {
          subject: "roadmap",
          field: "title",
          base: "NHS Wales App",
          pending: "NHS App",
          current: "Co-lead title",
        },
      ],
      missingItems: [],
    })
    await expect(refusedSave).resolves.toMatchObject({ status: "refused" })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(3)
    expect(ctx.double.writes[2]?.input.expectedVersion).toBe(VERSION_2)
    expect(
      ctx.double.writes[2]?.input.changes.roadmap.lastUpdated,
    ).toBeUndefined()
    ctx.double.writes[2]?.control.resolve(written(VERSION_3, T3))
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_3,
      unsyncedCount: 0,
    })
  })

  it("handles 409 scratch.version_conflict on POST .../save by checking GET .../scratch and entering 1A3 without blind retry (D2, D9)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Save conflict", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    expect(ctx.double.draftSaves).toHaveLength(1)
    ctx.double.draftSaves[0]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()

    expect(ctx.double.draftSaves).toHaveLength(1)
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })

    await expect(saving).resolves.toEqual({ status: "version-conflict" })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "absent",
      editingHeld: true,
    })
    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.title?.value,
    ).toBe("Save conflict")
  })

  it("settleDeferredSave applies undos recorded during Save and resumes syncing edits made during Save (STY-186)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Original edit", VERSION_1, T1)

    const savePromise = ctx.controller.saveDraft({
      afterSaved: () => Promise.resolve({ settleNow: false }),
    })
    await flushMicrotasks()

    // While Save is in flight, the user makes a second edit on another field.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { statusLabel: "Beta" }),
    )
    const savedRoadmap = saved(roadmap)
    ctx.double.draftSaves[0]?.control.resolve(savedRoadmap)
    await expect(savePromise).resolves.toEqual(savedRoadmap)
    // Auto-sync stays paused while WriteHold holds deferred settlement.
    expect(ctx.double.writes).toHaveLength(1)

    // Once WriteHold releases, settleDeferredSave drops the saved title edit and syncs
    // the concurrent Status edit cleanly with expectedVersion: null.
    ctx.controller.settleDeferredSave(items)
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBeNull()
    expect(ctx.double.writes[1]?.input.changes.roadmap).toEqual({
      statusLabel: { base: "", value: "Beta" },
    })
  })

  it("exposes replayed: true when a lost saveDraft is answered by a replay carrying a co-lead's newer snapshot (STY-187 D9, STY-227 S2)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "My draft edit", VERSION_1, T1)

    const seenAfterSaved: boolean[] = []
    const saving = ctx.controller.saveDraft({
      afterSaved: ({ replayed }) => {
        seenAfterSaved.push(replayed)
        return Promise.resolve({ settleNow: true, items })
      },
    })
    await flushMicrotasks()

    const coLeadNewer = createTestRoadmap("producta", "Co-lead newer title", {
      itemsLocation: roadmap.itemsLocation,
      published: false,
      draftStatus: {
        latestSnapshotId: SNAPSHOT_2,
        publication: null,
        hasUnpublishedChanges: true,
      },
    })
    const replayedOutcome = saved(coLeadNewer, { replayed: true })
    ctx.double.draftSaves[0]?.control.resolve(replayedOutcome)

    await expect(saving).resolves.toEqual(replayedOutcome)
    expect(seenAfterSaved).toEqual([true])
    expect(ctx.controller.getSnapshot().version).toBeNull()
  })

  it("enters 1A3 stale-tab recovery on first-attempt version-conflict during saveDraft", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Stale edit", VERSION_1, T1)

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.draftSaves[0]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()

    expect(ctx.double.reads).toHaveLength(2)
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

    await expect(saving).resolves.toEqual({ status: "version-conflict" })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "newer-scratch",
      editingHeld: true,
    })
  })

  it("blocks publishWithChanges with zero HTTP requests when roadmap.canPublish is false (ADR-019, STY-217)", async () => {
    const ctx = setup()
    const editorOnly = createTestRoadmap("producta", "NHS Wales App", {
      itemsLocation: roadmap.itemsLocation,
      canEdit: true,
      canPublish: false,
    })
    const hydrating = ctx.controller.hydrate(editorOnly, items)
    ctx.double.reads[0]?.control.resolve({ status: "absent" })
    await hydrating
    await syncTitle(ctx, "Editor-only draft change", VERSION_1, T1)

    await expect(ctx.controller.publishWithChanges()).resolves.toEqual({
      status: "blocked",
    })
    expect(ctx.double.saveAndPublishes).toHaveLength(0)
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.controller.getSnapshot().phase).toBe("synced")
  })

  it("keeps phase synced and preserves scratch on snapshot-unreadable from save-and-publish (STY-217)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Atomic edit", VERSION_1, T1)

    const saving = ctx.controller.publishWithChanges({ note: "Release note" })
    await flushMicrotasks()
    expect(ctx.double.saveAndPublishes).toHaveLength(1)

    ctx.double.saveAndPublishes[0]?.control.resolve({
      status: "snapshot-unreadable",
    })
    await expect(saving).resolves.toEqual({ status: "snapshot-unreadable" })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_1,
    })
    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(true)
  })

  it("returns to synced after stripping transient lastUpdated on a 403 from save-and-publish (STY-217)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Atomic edit", VERSION_1, T1)

    const saving = ctx.controller.publishWithChanges({
      today: "2026-12-18",
      note: "Release note",
    })
    await flushMicrotasks()
    // Transient lastUpdated PUT precedes save-and-publish.
    expect(ctx.double.writes).toHaveLength(2)
    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()

    expect(ctx.double.saveAndPublishes).toHaveLength(1)
    ctx.double.saveAndPublishes[0]?.control.reject(
      new AppError("forbidden", { status: 403 }),
    )
    await expect(saving).rejects.toMatchObject({ kind: "forbidden" })
    await flushMicrotasks()

    // Does not enter 1A4 forbidden or record uncertainSave; auto-sync immediately strips
    // the transient lastUpdated via PUT and returns to synced.
    expect(ctx.controller.getSnapshot().phase).toBe("syncing")
    expect(ctx.double.reads).toHaveLength(1)
    expect(ctx.double.writes).toHaveLength(3)
    expect(
      ctx.double.writes[2]?.input.changes.roadmap.lastUpdated,
    ).toBeUndefined()
    ctx.double.writes[2]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()
    expect(ctx.controller.getSnapshot().phase).toBe("synced")
    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(true)
  })

  it("starts no PUT after detach when cancellation fires immediately after tag resolution settles", async () => {
    const ctx = setup()
    let resolveTagsPromise: Promise<unknown> | null = null
    const originalResolveTags = ctx.double.repository.resolveTags.bind(
      ctx.double.repository,
    )
    ctx.double.repository.resolveTags = (tags) => {
      const promise = originalResolveTags(tags)
      resolveTagsPromise = promise
      return promise
    }
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editItem(c, undefined, item1, 0, { tags: "Patients, ActiveTag" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(
      written(VERSION_1, T1, {
        pendingTags: [{ id: PENDING_TAG_1, en: "ActiveTag", cy: "" }],
      }),
    )
    await flushMicrotasks()

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    expect(ctx.double.tagResolutions).toHaveLength(1)

    // Register cancellation as the second `.then` on the exact promise awaited for
    // `resolveTags`, so it runs immediately after the first continuation resumes.
    let writesAtDetach = -1
    expect(resolveTagsPromise).not.toBeNull()
    void Promise.resolve(resolveTagsPromise).then(() => {
      writesAtDetach = ctx.double.writes.length
      ctx.writeHold.discardAll()
      ctx.controller.detach()
    })
    ctx.double.tagResolutions[0]?.control.resolve({
      status: "resolved",
      tags: [
        {
          requestedId: PENDING_TAG_1,
          requestedEn: "ActiveTag",
          tag: { id: EXISTING_TAG_ID, en: "ActiveTag", cy: "" },
        },
      ],
    })
    await flushMicrotasks()
    await expect(saving).resolves.toEqual({ status: "let-go" })

    // Any PUT started before detach keeps VERSION_1; no PUT may start after detach.
    expect(ctx.double.writes).toHaveLength(writesAtDetach)
    for (const write of ctx.double.writes.slice(1)) {
      expect(write.input.expectedVersion).toBe(VERSION_1)
    }
  })

  it("starts no Save POST after writeHold let-go when cancellation fires immediately after pre-save scratch PUT settles", async () => {
    const ctx = setup()
    let latestWritePromise: Promise<unknown> | null = null
    const originalWriteScratch = ctx.double.repository.writeScratch.bind(
      ctx.double.repository,
    )
    ctx.double.repository.writeScratch = (target, input) => {
      const promise = originalWriteScratch(target, input)
      latestWritePromise = promise
      return promise
    }
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "NHS App", VERSION_1, T1)

    const saving = ctx.controller.saveDraft({ today: "2026-12-18" })
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)

    let savesAtLetGo = -1
    expect(latestWritePromise).not.toBeNull()
    void Promise.resolve(latestWritePromise).then(() => {
      savesAtLetGo = ctx.double.draftSaves.length
      ctx.writeHold.discardAll()
    })
    ctx.double.writes[1]?.control.resolve(written(VERSION_2, T2))
    await flushMicrotasks()

    // No Save POST may start after writeHold.discardAll() has let the run go.
    expect(ctx.double.draftSaves).toHaveLength(savesAtLetGo)
    ctx.controller.detach()
    await expect(saving).resolves.toEqual({ status: "let-go" })
  })
})
