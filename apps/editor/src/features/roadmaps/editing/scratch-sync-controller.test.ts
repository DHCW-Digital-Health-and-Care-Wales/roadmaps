import { describe, expect, it, vi } from "vitest"

import { removeItem, undoRemoval } from "@/domain/roadmap/item-removal"
import { addNewItem } from "@/domain/roadmap/new-item"
import {
  type ItemChanges,
  type ItemRemoval,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { deferred, flushMicrotasks } from "@/test/deferred"

import type { ScratchPresenceConfirmation } from "../hooks/roadmap-queries"
import { createWriteHoldStore } from "../write-hold/write-hold-store"
import { editItem, editRoadmap } from "./pending-changes"
import { createPendingChangesStore } from "./pending-changes-store"
import { createScratchSyncController } from "./scratch-sync-controller"
import {
  createControlledScratchRepository,
  loaded,
  saved,
  written,
} from "./testing/controlled-scratch-repository"

const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
const VERSION_2 = "0190f1c2-0000-7000-8000-0000000000b2"
const VERSION_3 = "0190f1c2-0000-7000-8000-0000000000b3"
const PENDING_TAG_1 = "0190f1c2-0000-7000-8000-0000000000c1"
const EXISTING_TAG_ID = "0190f1c2-0000-7000-8000-0000000000c2"
const NEW_ITEM_ID = "0190f1c2-0000-7000-8000-0000000000d1"
const ITEM_1_ID = "0190f1c2-0000-7000-8000-0000000000a1"
const ITEM_2_ID = "0190f1c2-0000-7000-8000-0000000000a2"
const TAG_PATIENTS = "0190f1c2-0000-7000-8000-0000000000e1"
const TAG_CARERS = "0190f1c2-0000-7000-8000-0000000000e2"
const PERSON_1 = "0190f1c2-0000-7000-8000-0000000000f1"
const PERSON_2 = "0190f1c2-0000-7000-8000-0000000000f2"

const T1 = Date.parse("2026-12-18T10:00:00.000Z")
const T2 = Date.parse("2026-12-18T10:05:00.000Z")
const T3 = Date.parse("2026-12-18T10:10:00.000Z")

const roadmap = createTestRoadmap("producta", "NHS Wales App", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  canEdit: true,
  canPublish: true,
})

const item1 = createTestRoadmapItem("Online booking", {
  id: ITEM_1_ID,
  placement: "now",
  phase: { en: "Beta", cy: "" },
  tags: [{ id: TAG_PATIENTS, en: "Patients", cy: "" }],
})
const item2 = createTestRoadmapItem("Wearables", {
  id: ITEM_2_ID,
  placement: "next",
  phase: { en: "Discovery", cy: "" },
})
const items = [item1, item2]

function setup({
  revision = 7,
  personId = PERSON_1,
  currentItems = items,
}: {
  revision?: number | undefined
  personId?: string | null
  currentItems?: readonly (typeof item1)[]
} = {}) {
  let latestItems = currentItems
  let activePerson = personId
  const double = createControlledScratchRepository(revision)
  const store = createPendingChangesStore(() => latestItems)
  const writeHold = createWriteHoldStore()
  const onUnauthenticated = vi.fn()
  const onScratchPresenceConfirmed =
    vi.fn<
      (hasScratch: boolean, confirmation: ScratchPresenceConfirmation) => void
    >()

  const controller = createScratchSyncController({
    tenantSlug: "dhcw",
    roadmapId: roadmap.id,
    store,
    repository: double.repository,
    writeHold,
    getItems: () => latestItems,
    getPersonId: () => activePerson,
    onUnauthenticated,
    scratchPresence: {
      readToken: () => 0,
      confirmed: onScratchPresenceConfirmed,
    },
  })

  return {
    double,
    store,
    writeHold,
    controller,
    onUnauthenticated,
    onScratchPresenceConfirmed,
    setItems(next: readonly (typeof item1)[]) {
      latestItems = next
    },
    setPerson(next: string | null) {
      activePerson = next
    },
  }
}

async function hydrateAbsent(ctx: ReturnType<typeof setup>) {
  const promise = ctx.controller.hydrate(roadmap, items)
  ctx.double.reads[0]?.control.resolve({ status: "absent" })
  await promise
}

async function syncTitle(
  ctx: ReturnType<typeof setup>,
  title: string,
  version: string,
  at: number,
) {
  ctx.store.update(roadmap.id, (c) => editRoadmap(c, roadmap, { title }))
  await flushMicrotasks()
  ctx.double.writes.at(-1)?.control.resolve(written(version, at))
  await flushMicrotasks()
}

describe("ScratchSyncController — S1: Only one operation owns the version", () => {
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

  it("routes Save through the queue: resolves active pending tags (skipping dormant), skips redundant PUT on same UUID, clears version before settling, and syncs edits made during Save with expectedVersion: null (D2, D5, D9)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) => {
      let next = editItem(c, undefined, item1, 0, {
        tags: "Patients, ActiveTag",
      })
      next = editItem(next, undefined, item2, 1, { tags: "DormantTag" })
      return removeItem(next, item2, 1)
    })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(1)
    ctx.double.writes[0]?.control.resolve(
      written(VERSION_1, T1, {
        pendingTags: [
          { id: PENDING_TAG_1, en: "ActiveTag", cy: "" },
          {
            id: "0190f1c2-0000-7000-8000-0000000000c9",
            en: "DormantTag",
            cy: "",
          },
        ],
      }),
    )
    await flushMicrotasks()

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()

    expect(ctx.double.tagResolutions).toHaveLength(1)
    expect(ctx.double.tagResolutions[0]?.tags).toEqual([
      { id: PENDING_TAG_1, en: "ActiveTag" },
    ])

    // Matching UUID: skips redundant PUT and posts POST .../save directly.
    ctx.double.tagResolutions[0]?.control.resolve({
      status: "resolved",
      tags: [
        {
          requestedId: PENDING_TAG_1,
          requestedEn: "ActiveTag",
          tag: { id: PENDING_TAG_1, en: "ActiveTag", cy: "" },
        },
      ],
    })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.draftSaves).toHaveLength(1)
    expect(ctx.double.draftSaves[0]?.input).toMatchObject({
      scratchVersion: VERSION_1,
    })

    // User makes a new edit while POST .../save is in flight.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Post-save vision" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    const savedRoadmap = saved(roadmap)
    ctx.double.draftSaves[0]?.control.resolve(savedRoadmap)
    await expect(saving).resolves.toEqual(savedRoadmap)
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: null,
      changes: {
        ...NO_CHANGES,
        roadmap: { vision: { base: "", value: "Post-save vision" } },
      },
    })
  })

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

  it("re-PUTs before Save when POST /tags swaps an existing tenant tag UUID, returns not-listed on retired tags, and retains a failed tag-ID rewrite across Retry and subsequent Saves (D2, D9, D10)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      addNewItem(
        c,
        { title: "New card", placement: "now", tags: "Existing Tag" },
        items,
        () => NEW_ITEM_ID,
      ),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(
      written(VERSION_1, T1, {
        pendingTags: [{ id: PENDING_TAG_1, en: "Existing Tag", cy: "" }],
      }),
    )
    await flushMicrotasks()

    // First Save: retired tag returns not-listed without PUT or POST .../save.
    const retiredSave = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.tagResolutions[0]?.control.resolve({
      status: "retired",
      retired: [{ en: "Existing Tag", cy: "" }],
      resolved: [],
    })
    await expect(retiredSave).resolves.toEqual({
      status: "not-listed",
      unlisted: {
        fields: [],
        tags: [{ en: "Existing Tag", cy: "" }],
        organisationIds: [],
      },
    })
    expect(ctx.double.writes).toHaveLength(1)

    // Second Save: POST /tags matches an existing tenant tag with a different UUID,
    // and the required replacement PUT fails on the network.
    const failingSave = ctx.controller.saveDraft()
    await flushMicrotasks()
    ctx.double.tagResolutions[1]?.control.resolve({
      status: "resolved",
      tags: [
        {
          requestedId: PENDING_TAG_1,
          requestedEn: "Existing Tag",
          tag: { id: EXISTING_TAG_ID, en: "Existing Tag", cy: "Tag" },
        },
      ],
    })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: VERSION_1,
      resolvedTags: [{ id: EXISTING_TAG_ID, en: "Existing Tag", cy: "Tag" }],
      pendingTags: [],
    })
    ctx.double.writes[1]?.control.reject(new AppError("network"))
    await expect(failingSave).rejects.toMatchObject({ kind: "network" })

    // Controller stays in 1A2 sync-failed with unsynced work until PUT confirms.
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "sync-failed",
      hasUnsyncedWork: true,
      version: VERSION_1,
    })

    // Third Save still remembers the unconfirmed tag rewrite and sends PUT before Save.
    const nextSave = ctx.controller.saveDraft()
    await flushMicrotasks()
    expect(ctx.double.tagResolutions).toHaveLength(2)
    expect(ctx.double.writes).toHaveLength(3)
    expect(ctx.double.writes[2]?.input).toMatchObject({
      expectedVersion: VERSION_1,
      resolvedTags: [{ id: EXISTING_TAG_ID, en: "Existing Tag", cy: "Tag" }],
    })
    expect(ctx.double.draftSaves).toHaveLength(0)

    ctx.double.writes[2]?.control.resolve(
      written(VERSION_2, T2, {
        resolvedTags: [{ id: EXISTING_TAG_ID, en: "Existing Tag", cy: "Tag" }],
      }),
    )
    await flushMicrotasks()

    expect(ctx.double.draftSaves).toHaveLength(1)
    expect(ctx.double.draftSaves[0]?.input.scratchVersion).toBe(VERSION_2)
    const savedDraft = saved({ ...roadmap, published: false })
    ctx.double.draftSaves[0]?.control.resolve(savedDraft)
    await expect(nextSave).resolves.toEqual(savedDraft)
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot().version).toBeNull()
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

  it("keeps one stable pending-tag UUIDv7 map per roadmap across untag/re-tag and preserves resolvedTags across writes (D9, STY-225)", async () => {
    const ctx = setup()
    const seededPending: ScratchTag = {
      id: PENDING_TAG_1,
      en: "Outpatients",
      cy: "",
    }
    const seededResolved: ScratchTag = {
      id: TAG_CARERS,
      en: "Carers",
      cy: "Gofalwyr",
    }

    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve(
      loaded({
        version: VERSION_1,
        updatedAt: T1,
        changes: {
          ...NO_CHANGES,
          items: [
            {
              item: item1,
              position: 0,
              fields: {
                tags: {
                  base: "Patients",
                  value: "Patients, Outpatients, Carers",
                },
              },
            },
          ],
        },
        pendingTags: [seededPending],
        resolvedTags: [seededResolved],
      }),
    )
    await hydrating

    ctx.store.update(roadmap.id, (c) =>
      editItem(c, c.items[0], item1, 0, { tags: "Patients, Carers" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(
      written(VERSION_2, T2, { resolvedTags: [seededResolved] }),
    )
    await flushMicrotasks()

    ctx.store.update(roadmap.id, (c) =>
      editItem(c, c.items[0], item1, 0, {
        tags: "Patients, Carers,  outpatients ",
      }),
    )
    await flushMicrotasks()

    expect(ctx.double.writes[1]?.input.pendingTags).toEqual([seededPending])
    expect(ctx.double.writes[1]?.input.resolvedTags).toEqual([seededResolved])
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
})

describe("ScratchSyncController — S2: Recovery never overwrites another tab", () => {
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
})

describe("ScratchSyncController — S3: Late answers cannot restart a discarded queue", () => {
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
})

describe("ScratchSyncController — unsynced-only work signal (STY-198 S1)", () => {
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
})

describe("ScratchSyncController — saveDraft and replay provenance (STY-227 S1–S2, STY-187 D2, D6–D9)", () => {
  const SNAPSHOT_1 = "0190f1c2-0000-7000-8000-000000000091"
  const SNAPSHOT_2 = "0190f1c2-0000-7000-8000-000000000092"
  const PRIOR_PUB = "0190f1c2-0000-7000-8000-000000000090"

  it("serialises saveDraft behind an in-flight PUT, resolves active tags only, sends note only on Save, and returns fresh roadmap with draftStatus", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Add a pending tag on active item1 and a dormant pending tag on removed item2.
    ctx.store.update(roadmap.id, (c) => {
      let next = editItem(c, undefined, item1, 0, {
        tags: "Patients, Active Draft Tag",
      })
      next = editItem(next, undefined, item2, 1, { tags: "Dormant Tag" })
      return removeItem(next, item2, 1)
    })
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    const afterSavedCalls: {
      public: boolean
      roadmap: typeof roadmap
      replayed: boolean
    }[] = []
    const saving = ctx.controller.saveDraft({
      note: "Draft before board review",
      afterSaved: (result) => {
        afterSavedCalls.push(result)
        return Promise.resolve({ settleNow: true, items })
      },
    })
    await flushMicrotasks()
    expect(ctx.double.draftSaves).toHaveLength(0)

    // Finish the in-flight PUT with a pending UUID for the active tag.
    ctx.double.writes[0]?.control.resolve(
      written(VERSION_1, T1, {
        pendingTags: [
          { id: PENDING_TAG_1, en: "Active Draft Tag", cy: "" },
          {
            id: "0190f1c2-0000-7000-8000-0000000000c9",
            en: "Dormant Tag",
            cy: "",
          },
        ],
      }),
    )
    await flushMicrotasks()

    // Only the active pending tag is sent to POST /tags (dormant tag skipped).
    expect(ctx.double.tagResolutions).toHaveLength(1)
    expect(ctx.double.tagResolutions[0]?.tags).toEqual([
      { id: PENDING_TAG_1, en: "Active Draft Tag" },
    ])

    // POST /tags matched an existing tenant tag UUID -> triggers one scratch re-PUT (no note).
    ctx.double.tagResolutions[0]?.control.resolve({
      status: "resolved",
      tags: [
        {
          requestedId: PENDING_TAG_1,
          requestedEn: "Active Draft Tag",
          tag: {
            id: EXISTING_TAG_ID,
            en: "Active Draft Tag",
            cy: "Tag Drafft",
          },
        },
      ],
    })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: VERSION_1,
      resolvedTags: [
        { id: EXISTING_TAG_ID, en: "Active Draft Tag", cy: "Tag Drafft" },
      ],
    })
    expect("note" in (ctx.double.writes[1]?.input ?? {})).toBe(false)
    expect(ctx.double.draftSaves).toHaveLength(0)

    ctx.double.writes[1]?.control.resolve(
      written(VERSION_2, T2, {
        resolvedTags: [
          { id: EXISTING_TAG_ID, en: "Active Draft Tag", cy: "Tag Drafft" },
        ],
      }),
    )
    await flushMicrotasks()

    expect(ctx.double.saveAndPublishes).toHaveLength(0)
    expect(ctx.double.draftSaves).toHaveLength(1)
    expect(ctx.double.draftSaves[0]?.input).toMatchObject({
      scratchVersion: VERSION_2,
      note: "Draft before board review",
    })

    const freshDraft = createTestRoadmap("producta", "NHS Wales App", {
      itemsLocation: roadmap.itemsLocation,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAPSHOT_1,
        publication: {
          snapshotId: PRIOR_PUB,
          publishedAt: "2026-12-17T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })
    const outcome = saved(freshDraft, { replayed: false })
    ctx.double.draftSaves[0]?.control.resolve(outcome)

    await expect(saving).resolves.toEqual(outcome)
    expect(afterSavedCalls).toEqual([
      { public: true, roadmap: freshDraft, replayed: false },
    ])
    expect(ctx.double.maxInFlight()).toBe(1)
    expect(ctx.controller.getSnapshot().version).toBeNull()
    expect(ctx.double.discards).toHaveLength(0)
  })

  it("skips a redundant scratch PUT when POST /tags keeps the pending UUID during saveDraft (STY-187 D2)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editItem(c, undefined, item1, 0, { tags: "Patients, Brand New Tag" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(
      written(VERSION_1, T1, {
        pendingTags: [{ id: PENDING_TAG_1, en: "Brand New Tag", cy: "" }],
      }),
    )
    await flushMicrotasks()

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    expect(ctx.double.tagResolutions).toHaveLength(1)

    ctx.double.tagResolutions[0]?.control.resolve({
      status: "resolved",
      tags: [
        {
          requestedId: PENDING_TAG_1,
          requestedEn: "Brand New Tag",
          tag: { id: PENDING_TAG_1, en: "Brand New Tag", cy: "" },
        },
      ],
    })
    await flushMicrotasks()

    // Same UUID returned -> zero extra PUT before saveDraft.
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.draftSaves).toHaveLength(1)
    expect(ctx.double.draftSaves[0]?.input.scratchVersion).toBe(VERSION_1)

    const fresh = saved(roadmap)
    ctx.double.draftSaves[0]?.control.resolve(fresh)
    await expect(saving).resolves.toEqual(fresh)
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
})

describe("ScratchSyncController — publishSnapshot without scratch writes (STY-227 S1, STY-187 D7–D8, STY-218 D7)", () => {
  const TARGET_SNAPSHOT = "0190f1c2-0000-7000-8000-000000000095"
  const PRIOR_SNAPSHOT = "0190f1c2-0000-7000-8000-000000000094"

  const publishedRoadmap = createTestRoadmap("producta", "NHS Wales App", {
    itemsLocation: roadmap.itemsLocation,
    published: true,
    draftStatus: {
      latestSnapshotId: TARGET_SNAPSHOT,
      publication: {
        snapshotId: TARGET_SNAPSHOT,
        publishedAt: "2026-12-18T12:00:00Z",
      },
      hasUnpublishedChanges: false,
    },
  })

  it("serialises behind an in-flight PUT, sends zero scratch/tag writes, and preserves held edits and scratch version", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Private edit stays private" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    const publishing = ctx.controller.publishSnapshot(roadmap, {
      snapshotId: TARGET_SNAPSHOT,
      expectedPublishedSnapshotId: PRIOR_SNAPSHOT,
    })
    await flushMicrotasks()
    // Queued behind the in-flight PUT (single writer, no overlap).
    expect(ctx.double.publishSnapshots).toHaveLength(0)

    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    expect(ctx.double.publishSnapshots).toHaveLength(1)
    expect(ctx.double.publishSnapshots[0]?.input).toEqual({
      snapshotId: TARGET_SNAPSHOT,
      expectedPublishedSnapshotId: PRIOR_SNAPSHOT,
    })

    ctx.double.publishSnapshots[0]?.control.resolve({
      status: "published",
      roadmap: publishedRoadmap,
      replayed: false,
    })

    await expect(publishing).resolves.toEqual({
      status: "published",
      roadmap: publishedRoadmap,
      replayed: false,
    })
    expect(ctx.double.maxInFlight()).toBe(1)
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.tagResolutions).toHaveLength(0)
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_1,
    })
    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.title,
    ).toEqual({
      base: "NHS Wales App",
      value: "Private edit stays private",
    })
  })

  it("runs cleanly when unattached in idle phase (direct snapshot visit) without hydrating or altering phase", async () => {
    const ctx = setup()

    const publishing = ctx.controller.publishSnapshot(roadmap, {
      snapshotId: TARGET_SNAPSHOT,
      expectedPublishedSnapshotId: null,
    })
    await flushMicrotasks()

    expect(ctx.double.reads).toHaveLength(0)
    expect(ctx.double.writes).toHaveLength(0)
    expect(ctx.double.publishSnapshots).toHaveLength(1)

    ctx.double.publishSnapshots[0]?.control.resolve({
      status: "published",
      roadmap: publishedRoadmap,
      replayed: false,
    })

    await expect(publishing).resolves.toEqual({
      status: "published",
      roadmap: publishedRoadmap,
      replayed: false,
    })
    expect(ctx.controller.getSnapshot().phase).toBe("idle")
  })

  it.each(["sync-failed", "stale-conflict", "unreadable"] as const)(
    "runs publishSnapshot without disturbing %s scratch phase",
    async (targetPhase) => {
      const ctx = setup()
      if (targetPhase === "unreadable") {
        const hydrating = ctx.controller.hydrate(roadmap, items)
        await flushMicrotasks()
        ctx.double.reads[0]?.control.resolve({ status: "unreadable" })
        await hydrating
      } else {
        await hydrateAbsent(ctx)
        ctx.store.update(roadmap.id, (c) =>
          editRoadmap(c, roadmap, { title: "Held edit" }),
        )
        await flushMicrotasks()
        if (targetPhase === "sync-failed") {
          ctx.double.writes[0]?.control.reject(new AppError("network"))
          await flushMicrotasks()
        } else {
          ctx.double.writes[0]?.control.resolve({ status: "version-conflict" })
          await flushMicrotasks()
          ctx.double.reads[1]?.control.resolve(
            loaded({
              version: VERSION_2,
              updatedAt: T2,
              changes: {
                ...NO_CHANGES,
                roadmap: {
                  title: { base: "NHS Wales App", value: "Other tab" },
                },
              },
            }),
          )
          await flushMicrotasks()
        }
      }
      expect(ctx.controller.getSnapshot().phase).toBe(targetPhase)

      const writesBefore = ctx.double.writes.length
      const publishing = ctx.controller.publishSnapshot(roadmap, {
        snapshotId: TARGET_SNAPSHOT,
        expectedPublishedSnapshotId: PRIOR_SNAPSHOT,
      })
      await flushMicrotasks()
      expect(ctx.double.writes).toHaveLength(writesBefore)
      expect(ctx.double.publishSnapshots).toHaveLength(1)

      ctx.double.publishSnapshots[0]?.control.resolve({
        status: "changed",
        roadmap: publishedRoadmap,
      })

      await expect(publishing).resolves.toEqual({
        status: "changed",
        roadmap: publishedRoadmap,
      })
      expect(ctx.controller.getSnapshot().phase).toBe(targetPhase)
      if (targetPhase === "sync-failed") {
        expect(ctx.controller.getSnapshot().error).toBe("network")
      }
    },
  )

  it("returns blocked without canPublish and sends zero publishSnapshot requests", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Kept edit", VERSION_1, T1)

    await expect(
      ctx.controller.publishSnapshot(
        { ...roadmap, canPublish: false },
        { snapshotId: TARGET_SNAPSHOT, expectedPublishedSnapshotId: null },
      ),
    ).resolves.toEqual({ status: "blocked" })
    expect(ctx.double.publishSnapshots).toHaveLength(0)
  })

  it("rejects 403 on publishSnapshot without entering forbidden so scratch tracking stays intact (STY-218 D7)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Kept edit", VERSION_1, T1)

    const forbiddenCall = ctx.controller.publishSnapshot(roadmap, {
      snapshotId: TARGET_SNAPSHOT,
      expectedPublishedSnapshotId: null,
    })
    await flushMicrotasks()
    ctx.double.publishSnapshots[0]?.control.reject(
      new AppError("forbidden", { status: 403 }),
    )
    await expect(forbiddenCall).rejects.toMatchObject({ kind: "forbidden" })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_1,
    })
  })

  it.each([
    { status: "roadmap-not-found" as const },
    { status: "snapshot-unreadable" as const },
  ])(
    "propagates $status from publishSnapshot without disturbing scratch phase",
    async (outcome) => {
      const ctx = setup()
      await hydrateAbsent(ctx)
      await syncTitle(ctx, "Kept edit", VERSION_1, T1)

      const publishing = ctx.controller.publishSnapshot(roadmap, {
        snapshotId: TARGET_SNAPSHOT,
        expectedPublishedSnapshotId: null,
      })
      await flushMicrotasks()
      ctx.double.publishSnapshots[0]?.control.resolve(outcome)
      await expect(publishing).resolves.toEqual(outcome)
      expect(ctx.controller.getSnapshot()).toMatchObject({
        phase: "synced",
        version: VERSION_1,
      })
    },
  )

  it("settles an in-flight publishSnapshot as let-go on detach", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Kept edit", VERSION_1, T1)

    const inFlight = ctx.controller.publishSnapshot(roadmap, {
      snapshotId: TARGET_SNAPSHOT,
      expectedPublishedSnapshotId: null,
    })
    await flushMicrotasks()
    ctx.controller.detach()
    await expect(inFlight).resolves.toEqual({ status: "let-go" })
  })

  it("handles 401 on publishSnapshot when unattached without flipping phase to synced on reconnect", async () => {
    const unattachedCtx = setup()
    const first = unattachedCtx.controller.publishSnapshot(roadmap, {
      snapshotId: TARGET_SNAPSHOT,
      expectedPublishedSnapshotId: null,
    })
    await flushMicrotasks()
    unattachedCtx.double.publishSnapshots[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(first).rejects.toMatchObject({ kind: "unauthenticated" })
    expect(unattachedCtx.onUnauthenticated).toHaveBeenCalledTimes(1)
    expect(unattachedCtx.controller.getSnapshot().phase).toBe("idle")

    unattachedCtx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(unattachedCtx.controller.getSnapshot().phase).toBe("idle")
  })

  it("handles 401 on publishSnapshot when attached in synced phase without auto-resuming publish", async () => {
    const attachedCtx = setup()
    await hydrateAbsent(attachedCtx)
    await syncTitle(attachedCtx, "Kept draft", VERSION_1, T1)

    const second = attachedCtx.controller.publishSnapshot(roadmap, {
      snapshotId: TARGET_SNAPSHOT,
      expectedPublishedSnapshotId: null,
    })
    await flushMicrotasks()
    attachedCtx.double.publishSnapshots[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(second).rejects.toMatchObject({ kind: "unauthenticated" })
    expect(attachedCtx.controller.getSnapshot().phase).toBe("unauthenticated")

    // Reconnecting as the same person restores synced phase and never auto-resumes publish.
    attachedCtx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(attachedCtx.controller.getSnapshot().phase).toBe("synced")
    expect(attachedCtx.double.publishSnapshots).toHaveLength(1)
  })

  it.each(["sync-invalid", "sync-failed"] as const)(
    "preserves %s recovery phase across 401 and reconnect on publishSnapshot",
    async (recoveryPhase) => {
      const ctx = setup()
      await hydrateAbsent(ctx)
      ctx.store.update(roadmap.id, (c) =>
        editRoadmap(c, roadmap, { title: "Held recovery edit" }),
      )
      await flushMicrotasks()
      if (recoveryPhase === "sync-invalid") {
        ctx.double.writes[0]?.control.resolve({ status: "invalid" })
      } else {
        ctx.double.writes[0]?.control.reject(new AppError("network"))
      }
      await flushMicrotasks()
      expect(ctx.controller.getSnapshot().phase).toBe(recoveryPhase)

      const first = ctx.controller.publishSnapshot(roadmap, {
        snapshotId: TARGET_SNAPSHOT,
        expectedPublishedSnapshotId: null,
      })
      const second = ctx.controller.publishSnapshot(roadmap, {
        snapshotId: TARGET_SNAPSHOT,
        expectedPublishedSnapshotId: PRIOR_SNAPSHOT,
      })
      await flushMicrotasks()
      ctx.double.publishSnapshots[0]?.control.reject(
        new AppError("unauthenticated", { status: 401 }),
      )
      await expect(first).rejects.toMatchObject({ kind: "unauthenticated" })
      await expect(second).rejects.toMatchObject({ kind: "unauthenticated" })
      expect(ctx.onUnauthenticated).toHaveBeenCalledTimes(1)
      expect(ctx.double.publishSnapshots).toHaveLength(1)

      ctx.controller.resumeForPerson(PERSON_1)
      await flushMicrotasks()
      expect(ctx.controller.getSnapshot().phase).toBe(recoveryPhase)
      if (recoveryPhase === "sync-failed") {
        expect(ctx.controller.getSnapshot().error).toBe("network")
      }
    },
  )

  it("serialises unpublishRoadmap without writing scratch, preserves scratch state on 403, blocks without canPublish and never auto-resumes on 401 (STY-218 D5, D7)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    await syncTitle(ctx, "Private note", VERSION_1, T1)

    await expect(
      ctx.controller.unpublishRoadmap({ ...roadmap, canPublish: false }),
    ).resolves.toEqual({ status: "blocked" })
    expect(ctx.double.unpublishes).toHaveLength(0)

    const unpublishing = ctx.controller.unpublishRoadmap(roadmap)
    await flushMicrotasks()
    expect(ctx.double.unpublishes).toHaveLength(1)
    expect(ctx.double.writes).toHaveLength(1)
    const freshUnpublished = createTestRoadmap(roadmap.id, roadmap.title.en, {
      published: false,
      draftStatus: {
        latestSnapshotId: TARGET_SNAPSHOT,
        publication: null,
        hasUnpublishedChanges: true,
      },
    })
    ctx.double.unpublishes[0]?.control.resolve({
      status: "unpublished",
      roadmap: freshUnpublished,
      replayed: false,
    })
    await expect(unpublishing).resolves.toEqual({
      status: "unpublished",
      roadmap: freshUnpublished,
      replayed: false,
    })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_1,
    })

    const forbidden = ctx.controller.unpublishRoadmap(roadmap)
    await flushMicrotasks()
    ctx.double.unpublishes[1]?.control.reject(
      new AppError("forbidden", { status: 403 }),
    )
    await expect(forbidden).rejects.toMatchObject({ kind: "forbidden" })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_1,
    })

    const expired = ctx.controller.unpublishRoadmap(roadmap)
    await flushMicrotasks()
    ctx.double.unpublishes[2]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(expired).rejects.toMatchObject({ kind: "unauthenticated" })
    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(ctx.double.unpublishes).toHaveLength(3)
  })
})

describe("ScratchSyncController — recheckUnconfirmedSave and let-go isolation (STY-227 S2, STY-187 D11)", () => {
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

  it("increments snapshot.generation on detach and access loss, and consumedUncertainSaves when an unconfirmed save lands (STY-187 D9, D10)", async () => {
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
