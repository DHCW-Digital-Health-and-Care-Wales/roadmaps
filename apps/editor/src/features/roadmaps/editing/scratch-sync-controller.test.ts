import { describe, expect, it, vi } from "vitest"

import { removeItem, undoRemoval } from "@/domain/roadmap/item-removal"
import { addNewItem } from "@/domain/roadmap/new-item"
import {
  type ItemChanges,
  type ItemRemoval,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type {
  DiscardScratchGuard,
  DiscardScratchOutcome,
  ReadScratchOutcome,
  ResolveTagsOutcome,
  RoadmapScratchRepository,
  SaveScratchInput,
  SaveScratchOutcome,
  ScratchTag,
  TagResolutionRequest,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"

import { createWriteHoldStore } from "../write-hold/write-hold-store"
import { editItem, editRoadmap, undoRoadmap } from "./pending-changes"
import { createPendingChangesStore } from "./pending-changes-store"
import {
  createScratchSyncController,
  type ScratchSyncController,
} from "./scratch-sync-controller"

interface Deferred<T> {
  readonly promise: Promise<T>
  readonly resolve: (value: T) => void
  readonly reject: (reason: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** Flushes queued microtasks so async steps advance deterministically. */
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve()
  }
}

const PERSON_1 = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const PERSON_2 = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"

const ITEM_1_ID = "0190f1c2-0000-7000-8000-0000000000a1"
const ITEM_2_ID = "0190f1c2-0000-7000-8000-0000000000a2"
const NEW_ITEM_ID = "0190f1c2-0000-7000-8000-000000000099"
const TAG_PATIENTS = "0190f1c2-0000-7000-8000-000000000001"
const TAG_CARERS = "0190f1c2-0000-7000-8000-000000000003"
const PENDING_TAG_1 = "0190f1c2-0000-7000-8000-0000000000d1"
const PENDING_TAG_DORMANT = "0190f1c2-0000-7000-8000-0000000000d2"
const EXISTING_TAG_ID = "0190f1c2-0000-7000-8000-0000000000e9"
const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
const VERSION_2 = "0190f1c2-0000-7000-8000-0000000000b2"
const VERSION_3 = "0190f1c2-0000-7000-8000-0000000000b3"
const T1 = Date.parse("2026-12-18T09:00:00Z")
const T2 = Date.parse("2026-12-18T09:05:00Z")
const T3 = Date.parse("2026-12-18T09:10:00Z")

const roadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  itemsLocation: "c0ffee00-0000-4000-8000-000000000001",
  canEdit: true,
  canPublish: true,
})

const item1 = createTestRoadmapItem("Booking", {
  id: ITEM_1_ID,
  placement: "now",
  tags: [{ id: TAG_PATIENTS, en: "Patients", cy: "Cleifion" }],
})

const item2 = createTestRoadmapItem("Wearables", {
  id: ITEM_2_ID,
  placement: "later",
  tags: [{ id: TAG_CARERS, en: "Carers", cy: "Gofalwyr" }],
})

const items = [item1, item2]

interface ControlledScratchDouble {
  readonly repository: RoadmapScratchRepository
  readonly reads: {
    readonly items: readonly (typeof item1)[]
    readonly signal: AbortSignal | undefined
    readonly control: Deferred<ReadScratchOutcome>
  }[]
  readonly writes: {
    readonly input: WriteScratchInput
    readonly control: Deferred<WriteScratchOutcome>
  }[]
  readonly discards: {
    readonly guard: DiscardScratchGuard
    readonly control: Deferred<DiscardScratchOutcome>
  }[]
  readonly tagResolutions: {
    readonly tags: readonly TagResolutionRequest[]
    readonly control: Deferred<ResolveTagsOutcome>
  }[]
  readonly saves: {
    readonly input: SaveScratchInput
    readonly control: Deferred<SaveScratchOutcome>
  }[]
  readonly inFlightCount: () => number
  readonly maxInFlight: () => number
  setRevision: (rev: number | undefined) => void
}

/**
 * Controlled asynchronous repository double that records every request, asserts
 * concurrency ceilings, and lets tests settle answers in any order.
 */
function createControlledScratchRepository(
  initialRevision: number | undefined = 7,
): ControlledScratchDouble {
  let revision: number | undefined = initialRevision
  let inFlight = 0
  let peak = 0
  const track = <T>(control: Deferred<T>): Promise<T> => {
    inFlight += 1
    peak = Math.max(peak, inFlight)
    return control.promise.finally(() => {
      inFlight -= 1
    })
  }

  const reads: ControlledScratchDouble["reads"] = []
  const writes: ControlledScratchDouble["writes"] = []
  const discards: ControlledScratchDouble["discards"] = []
  const tagResolutions: ControlledScratchDouble["tagResolutions"] = []
  const saves: ControlledScratchDouble["saves"] = []

  const repository: RoadmapScratchRepository = {
    itemsRevision: () => revision,
    readScratch(_roadmap, readItems, options) {
      const control = deferred<ReadScratchOutcome>()
      reads.push({ items: readItems, signal: options?.signal, control })
      return track(control)
    },
    writeScratch(_roadmap, input) {
      const control = deferred<WriteScratchOutcome>()
      writes.push({ input, control })
      return track(control)
    },
    discardScratch(_roadmap, guard) {
      const control = deferred<DiscardScratchOutcome>()
      discards.push({ guard, control })
      return track(control)
    },
    resolveTags(tags) {
      const control = deferred<ResolveTagsOutcome>()
      tagResolutions.push({ tags, control })
      return track(control)
    },
    saveScratch(_roadmap, input) {
      const control = deferred<SaveScratchOutcome>()
      saves.push({ input, control })
      return track(control)
    },
  }

  return {
    repository,
    reads,
    writes,
    discards,
    tagResolutions,
    saves,
    inFlightCount: () => inFlight,
    maxInFlight: () => peak,
    setRevision(rev) {
      revision = rev
    },
  }
}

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
  const controller: ScratchSyncController = createScratchSyncController({
    tenantSlug: "dhcw",
    roadmapId: roadmap.id,
    store,
    writeHold,
    repository: double.repository,
    getPersonId: () => activePerson,
    onUnauthenticated,
  })

  return {
    double,
    store,
    writeHold,
    controller,
    onUnauthenticated,
    setItems(next: readonly (typeof item1)[]) {
      latestItems = next
    },
    setPersonId(next: string | null) {
      activePerson = next
    },
  }
}

async function hydrateAbsent(
  ctx: ReturnType<typeof setup>,
  r = roadmap,
  itms = items,
) {
  const promise = ctx.controller.hydrate(r, itms)
  expect(ctx.double.reads).toHaveLength(1)
  ctx.double.reads[0]?.control.resolve({ status: "absent" })
  await promise
}

describe("ScratchSyncController — S1: Only one operation owns the version", () => {
  it("hydrates once per tab (deduplicating StrictMode double-invoke) and never calls GET when !canEdit (D14)", async () => {
    const ctx = setup()

    // Read-only roadmap never requests GET .../scratch.
    await ctx.controller.hydrate({ ...roadmap, canEdit: false }, items)
    expect(ctx.double.reads).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "idle",
      editingHeld: false,
      version: null,
    })

    // Double-invoking hydrate synchronously (StrictMode) starts only one GET.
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
        // Already converged with `roadmap.title.en` ("NHS Wales App") -> dropped by reconcileRoadmap!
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
    ctx.double.reads[0]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_1,
        baseRevision: 5,
        updatedAt: T1,
        changes: hydratedChanges,
        pendingTags: [pendingTag],
        resolvedTags: [resolvedTag],
        reconciliation: { droppedOrphanCount: 2, changed: true },
      },
    })
    await flushMicrotasks()

    // Converged title was dropped; surviving vision edit triggers ONE reconciling PUT
    // keeping original baseRevision=5 and expectedVersion=VERSION_1.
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

    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_2,
      updatedAt: T2,
      pendingTags: [],
      resolvedTags: [],
    })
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
    // Roadmap title edit has converged on the server -> reconcileRoadmap leaves 0 edits.
    const convergedOnly: RoadmapChanges = {
      ...NO_CHANGES,
      roadmap: { title: { base: "Old", value: "NHS Wales App" } },
    }

    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_1,
        baseRevision: 5,
        updatedAt: T1,
        changes: convergedOnly,
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 1, changed: true },
      },
    })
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
      roadmap: { vision: { base: "", value: "Clean vision" } },
    }

    const hydrating = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[0]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_1,
        baseRevision: 5,
        updatedAt: T1,
        changes: cleanChanges,
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 0, changed: false },
      },
    })
    await hydrating
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(0)
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_1,
      updatedAt: T1,
      unsyncedCount: 0,
      hasUnsyncedWork: false,
    })
  })

  it("serialises edits one request at a time, coalesces overlapping edits and hands returned versions forward (D6)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Edit 1 starts PUT #1 immediately with expectedVersion: null.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS App 1" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.writes[0]?.input.expectedVersion).toBeNull()
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "syncing",
      hasUnsyncedWork: true,
    })

    // Edits 2 and 3 arrive while PUT #1 is in flight -> coalesced, no concurrent PUT.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS App 2" }),
    )
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Better care" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.maxInFlight()).toBe(1)

    // Settle PUT #1 -> triggers ONE coalesced PUT #2 carrying VERSION_1.
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBe(VERSION_1)
    expect(ctx.double.writes[1]?.input.changes.roadmap).toEqual({
      title: { base: "NHS Wales App", value: "NHS App 2" },
      vision: { base: "", value: "Better care" },
    })
    expect(ctx.double.maxInFlight()).toBe(1)

    ctx.double.writes[1]?.control.resolve({
      status: "written",
      version: VERSION_2,
      updatedAt: T2,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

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

    // Edit 1 starts PUT #1; user undoes Edit 1 while PUT #1 is still in flight.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Temporary" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    ctx.store.update(roadmap.id, undoRoadmap)
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(0)

    // PUT #1 resolves -> controller sees zero net edits and sends DELETE ?expectedVersion=VERSION_1.
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(1)
    expect(ctx.double.discards[0]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })
    expect(ctx.double.maxInFlight()).toBe(1)

    ctx.double.discards[0]?.control.resolve({ status: "discarded" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: null,
      baseRevision: null,
      unsyncedCount: 0,
    })
  })

  it("waits for an in-flight PUT to settle before sending confirmed Discard DELETE with the returned version (D6)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS App" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    const discarding = ctx.controller.discard()
    await flushMicrotasks()
    expect(ctx.double.discards).toHaveLength(0)
    // Local edits stay in store until DELETE is confirmed.
    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(true)

    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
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

  it("routes Save through the queue: resolves active pending tags (skipping dormant), skips redundant PUT on same UUID, clears version before settling, and syncs edits made during Save with expectedVersion: null (D2, D5, D9)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Active edit on item1 with private tag "Outpatients", plus dormant edit with
    // private tag "Dormant only" beneath item2's removal.
    ctx.store.update(roadmap.id, (c) =>
      editItem(c, undefined, item1, 0, {
        tags: "Patients, Outpatients",
      }),
    )
    ctx.store.update(roadmap.id, (c) =>
      editItem(c, undefined, item2, 1, {
        tags: "Carers, Dormant only",
      }),
    )
    ctx.store.update(roadmap.id, (c) => removeItem(c, item2, 1))
    await flushMicrotasks()

    // First PUT writes both edits (including dormant) and mints stable UUIDv7s.
    expect(ctx.double.writes).toHaveLength(1)
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [
        { id: PENDING_TAG_1, en: "Outpatients", cy: "" },
        { id: PENDING_TAG_DORMANT, en: "Dormant only", cy: "" },
      ],
      resolvedTags: [],
    })
    await flushMicrotasks()
    // Second coalesced PUT (for item2 + removal arriving while PUT #1 ran).
    if (ctx.double.writes.length === 2) {
      ctx.double.writes[1]?.control.resolve({
        status: "written",
        version: VERSION_2,
        updatedAt: T2,
        pendingTags: [
          { id: PENDING_TAG_1, en: "Outpatients", cy: "" },
          { id: PENDING_TAG_DORMANT, en: "Dormant only", cy: "" },
        ],
        resolvedTags: [],
      })
      await flushMicrotasks()
    }
    const syncedVersion = ctx.controller.getSnapshot().version
    const writesBeforeSave = ctx.double.writes.length

    // Start Save: resolves ONLY active "Outpatients" with PENDING_TAG_1 (NOT "Dormant only").
    const saving = ctx.controller.save()
    await flushMicrotasks()

    expect(ctx.double.tagResolutions).toHaveLength(1)
    expect(ctx.double.tagResolutions[0]?.tags).toEqual([
      { id: PENDING_TAG_1, en: "Outpatients" },
    ])

    // POST /tags creates with the SAME UUIDv7 -> no redundant PUT before POST .../save.
    ctx.double.tagResolutions[0]?.control.resolve({
      status: "resolved",
      tags: [
        {
          requestedId: PENDING_TAG_1,
          tag: { id: PENDING_TAG_1, en: "Outpatients", cy: "" },
        },
      ],
    })
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(writesBeforeSave)
    expect(ctx.double.saves).toHaveLength(1)
    expect(ctx.double.saves[0]?.input).toMatchObject({
      mode: "save",
      scratchVersion: syncedVersion,
    })

    // User makes a new edit WHILE POST .../save is in flight -> waits behind Save!
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Post-save vision" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(writesBeforeSave)
    expect(ctx.double.maxInFlight()).toBe(1)

    // Save succeeds -> version clears to null BEFORE settling (zero DELETE), and the
    // edit made during Save syncs next with expectedVersion: null!
    ctx.double.setRevision(8)
    ctx.double.saves[0]?.control.resolve({ status: "saved", public: true })
    await expect(saving).resolves.toEqual({ status: "saved", public: true })
    await flushMicrotasks()

    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.double.writes).toHaveLength(writesBeforeSave + 1)
    const postSaveWrite = ctx.double.writes.at(-1)?.input
    expect(postSaveWrite?.expectedVersion).toBeNull()
    expect(postSaveWrite?.baseRevision).toBe(8)
    expect(postSaveWrite?.changes.roadmap).toEqual({
      vision: { base: "", value: "Post-save vision" },
    })
    expect(postSaveWrite?.changes.items).toEqual([])
    expect(postSaveWrite?.changes.removals).toEqual([])
  })

  it("re-PUTs the scratch before Save only when POST /tags matched an existing tag with a different UUID, and returns not-listed on retired tags (D2, D9)", async () => {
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
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [{ id: PENDING_TAG_1, en: "Existing Tag", cy: "" }],
      resolvedTags: [],
    })
    await flushMicrotasks()

    // First Save: server says tag is retired -> returns not-listed, no PUT or POST .../save.
    const retiredSave = ctx.controller.save()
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
    expect(ctx.double.saves).toHaveLength(0)

    // Second Save: POST /tags matches an existing tenant tag with EXISTING_TAG_ID !== PENDING_TAG_1.
    const matchedSave = ctx.controller.save()
    await flushMicrotasks()
    ctx.double.tagResolutions[1]?.control.resolve({
      status: "resolved",
      tags: [
        {
          requestedId: PENDING_TAG_1,
          tag: { id: EXISTING_TAG_ID, en: "Existing Tag", cy: "Tag" },
        },
      ],
    })
    await flushMicrotasks()

    // Swapped ID triggers one PUT carrying EXISTING_TAG_ID in resolvedTags before Save.
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: VERSION_1,
      resolvedTags: [{ id: EXISTING_TAG_ID, en: "Existing Tag", cy: "Tag" }],
      pendingTags: [],
    })
    ctx.double.writes[1]?.control.resolve({
      status: "written",
      version: VERSION_2,
      updatedAt: T2,
      pendingTags: [],
      resolvedTags: [{ id: EXISTING_TAG_ID, en: "Existing Tag", cy: "Tag" }],
    })
    await flushMicrotasks()

    expect(ctx.double.saves).toHaveLength(1)
    expect(ctx.double.saves[0]?.input.scratchVersion).toBe(VERSION_2)
    ctx.double.saves[0]?.control.resolve({ status: "saved", public: false })
    await expect(matchedSave).resolves.toEqual({
      status: "saved",
      public: false,
    })
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot().version).toBeNull()
  })

  it("auto-resyncs cleanly when a refused or failed Save carried lastUpdated: { overwrite: true } (D9, D16)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Case 1: Regular Save with an edit + "Mark as updated today", refused with conflict.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS App" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    const refusedSave = ctx.controller.save({ today: "2026-12-18" })
    await flushMicrotasks()

    // Pre-save PUT writes lastUpdated: { overwrite: true }.
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.changes.roadmap.lastUpdated).toEqual({
      base: "",
      value: "2026-12-18",
      overwrite: true,
    })
    ctx.double.writes[1]?.control.resolve({
      status: "written",
      version: VERSION_2,
      updatedAt: T2,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    // POST .../save is refused with conflict.
    ctx.double.saves[0]?.control.resolve({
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

    // Controller automatically detects the undone lastUpdated overwrite and re-PUTs without it!
    expect(ctx.double.writes).toHaveLength(3)
    expect(ctx.double.writes[2]?.input.expectedVersion).toBe(VERSION_2)
    expect(
      ctx.double.writes[2]?.input.changes.roadmap.lastUpdated,
    ).toBeUndefined()
    ctx.double.writes[2]?.control.resolve({
      status: "written",
      version: VERSION_3,
      updatedAt: T3,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_3,
      unsyncedCount: 0,
    })
  })

  it("routes Publish-with-changes (including Mark-as-updated-today with zero edits) through the controller and deletes the transient scratch if it fails (D16)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Zero pending edits in store, only today: "2026-12-18" via save-and-publish.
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
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    expect(ctx.double.saves).toHaveLength(1)
    expect(ctx.double.saves[0]?.input).toMatchObject({
      mode: "save-and-publish",
      scratchVersion: VERSION_1,
    })

    // Save-and-publish fails with 500 -> transient date-only scratch auto-deletes cleanly!
    ctx.double.saves[0]?.control.reject(
      new AppError("unknown", { status: 500, retryable: true }),
    )
    await expect(failingPublish).rejects.toMatchObject({ status: 500 })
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
    ctx.double.reads[0]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_1,
        baseRevision: 7,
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
        reconciliation: { droppedOrphanCount: 0, changed: false },
      },
    })
    await hydrating

    // User untags "Outpatients", keeping "Carers" -> PUT still passes seeded pending/resolved maps.
    ctx.store.update(roadmap.id, (c) =>
      editItem(c, c.items[0], item1, 0, { tags: "Patients, Carers" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_2,
      updatedAt: T2,
      pendingTags: [],
      resolvedTags: [seededResolved],
    })
    await flushMicrotasks()

    // User re-tags "  outpatients " -> controller still seeds PENDING_TAG_1 so UUIDv7 stays stable!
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

    // Edit 1 synced at VERSION_1.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Vision A" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    // Clean tab + More -> Refresh finds VERSION_2 from Tab A -> adopts VERSION_2 cleanly!
    const refreshClean = ctx.controller.refresh(roadmap, items)
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_2,
        baseRevision: 7,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { vision: { base: "", value: "Vision from Tab A" } },
        },
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 0, changed: false },
      },
    })
    await refreshClean

    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.vision?.value,
    ).toBe("Vision from Tab A")
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
      unsyncedCount: 0,
    })

    // Now make a local edit whose PUT fails (1A2), then More -> Refresh finds VERSION_3 -> enters 1A3!
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Local unsynced" }),
    )
    await flushMicrotasks()
    ctx.double.writes[1]?.control.reject(new AppError("network"))
    await flushMicrotasks()
    expect(ctx.controller.getSnapshot().phase).toBe("sync-failed")

    const refreshDirty = ctx.controller.refresh(roadmap, items)
    await flushMicrotasks()
    ctx.double.reads[2]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_3,
        baseRevision: 7,
        updatedAt: T3,
        changes: {
          ...NO_CHANGES,
          roadmap: { vision: { base: "", value: "Vision 3" } },
        },
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 0, changed: false },
      },
    })
    await refreshDirty

    // Local work is NOT overwritten!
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

    // Start a PUT editing item2.
    ctx.store.update(roadmap.id, (c) =>
      editItem(c, undefined, item2, 1, { title: "Wearables v2" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    // Trigger More -> Refresh while the PUT is still in flight, with item2 deleted by a co-lead.
    const refreshedItems = [item1]
    ctx.double.setRevision(8)
    const refreshing = ctx.controller.refresh(roadmap, refreshedItems)
    await flushMicrotasks()
    // Refresh must wait behind the in-flight PUT (one request at a time).
    expect(ctx.double.reads).toHaveLength(1)

    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    // Now GET .../scratch runs for Refresh with the same VERSION_1, but hydrateScratch drops orphaned item2.
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_1,
        baseRevision: 7,
        updatedAt: T1,
        changes: NO_CHANGES,
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 1, changed: true },
      },
    })
    await flushMicrotasks()

    // Because reconciliation dropped the only edit, Refresh writes back once with versioned DELETE.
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

    // Explicit Retry re-attempts GET .../scratch.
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

    // Sync Edit 1 at VERSION_1.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "NHS App", vision: "V1" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    // Now undo title (keeping vision) -> PUT #2 fails with network error.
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

    // Further edits update unsyncedCount without starting a retry loop.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { statusLabel: "Live" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.controller.getSnapshot().unsyncedCount).toBe(2)

    // Explicit Retry resumes with the latest coalesced state.
    const retrying = ctx.controller.retry()
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(3)
    expect(ctx.double.writes[2]?.input.expectedVersion).toBe(VERSION_1)
    ctx.double.writes[2]?.control.resolve({
      status: "written",
      version: VERSION_2,
      updatedAt: T2,
      pendingTags: [],
      resolvedTags: [],
    })
    await retrying
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
      unsyncedCount: 0,
      error: null,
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

    // Retry does NOT loop an unchanged invalid payload.
    await ctx.controller.retry()
    expect(ctx.double.writes).toHaveLength(1)

    // Fixing the edit attempts the new payload.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Short title" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(2)
    ctx.double.writes[1]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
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

    // Sync V1, then edit -> PUT gets 409 scratch.version_conflict.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Tab B 1" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Tab B unsynced" }),
    )
    await flushMicrotasks()
    ctx.double.writes[1]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()

    // Never blindly retries PUT with expectedVersion: null; calls GET .../scratch instead!
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.reads).toHaveLength(2)

    // Case A: server answers absent (Tab A saved or discarded it).
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "absent",
      editingHeld: true,
      unsyncedCount: 1,
    })
    // Local work is preserved until explicit Load latest.
    expect(
      ctx.store.getSnapshot().changes.get(roadmap.id)?.roadmap.vision?.value,
    ).toBe("Tab B unsynced")

    // Explicit Load latest fetches fresh GET .../scratch and adopts it.
    const loading = ctx.controller.loadLatest(roadmap, items)
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(3)
    ctx.double.reads[2]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_2,
        baseRevision: 7,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Tab A latest" } },
        },
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 0, changed: false },
      },
    })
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

    // 409 on DELETE (confirmed Discard) also enters 1A3 via GET .../scratch!
    const discarding = ctx.controller.discard()
    await flushMicrotasks()
    ctx.double.discards[0]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(4)
    ctx.double.reads[3]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_3,
        baseRevision: 7,
        updatedAt: T3,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Tab A v3" } },
        },
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 0, changed: false },
      },
    })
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

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Save conflict" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    const saving = ctx.controller.save()
    await flushMicrotasks()
    expect(ctx.double.saves).toHaveLength(1)
    ctx.double.saves[0]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()

    // Never blindly retries POST .../save or PUT; checks GET .../scratch instead.
    expect(ctx.double.saves).toHaveLength(1)
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })

    await expect(saving).resolves.toEqual({ status: "version-conflict" })
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "absent",
      editingHeld: true,
    })
    // Local edits remain intact until Load latest.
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

    // Ordinary discard() must NOT send unconditional DELETE.
    await expect(ctx.controller.discard()).resolves.toEqual({
      status: "blocked",
    })
    expect(ctx.double.discards).toHaveLength(0)

    // Explicit discardUnreadable() sends { mode: "unconditional" }.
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

  it("halts immediately on 403 access loss and canEdit flips (tab-only discard sends zero DELETE) and on 404 retirement (S5, D4, D14)", async () => {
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

    // Further edits do not trigger writes.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Still tab-only" }),
    )
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)

    // Tab-only Discard clears local edits with ZERO DELETE .../scratch calls.
    await expect(ctx.controller.discard()).resolves.toEqual({
      status: "discarded",
    })
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.store.getSnapshot().changes.has(roadmap.id)).toBe(false)

    // Mid-session canEdit false -> true hydrates again!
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
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Mid-edit flip" }),
    )
    await flushMicrotasks()
    ctx.double.writes[1]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    await ctx.controller.syncAccess({ ...roadmap, canEdit: false }, items)
    expect(ctx.double.reads).toHaveLength(2)
    expect(ctx.double.discards).toHaveLength(0)
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "forbidden",
      version: null,
      unsyncedCount: 1,
    })

    // 404 retirement halts sync immediately.
    const ctx404 = setup()
    await hydrateAbsent(ctx404)
    ctx404.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Retired" }),
    )
    await flushMicrotasks()
    ctx404.double.writes[0]?.control.resolve({ status: "not-found" })
    await flushMicrotasks()
    expect(ctx404.controller.getSnapshot().phase).toBe("not-found")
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

    // Same person returns expired -> connected: auto-resumes versioned PUT.
    ctx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()

    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input.expectedVersion).toBeNull()

    // Resumed PUT hits 409 -> enters 1A3 stale-tab conflict via GET .../scratch!
    ctx.double.writes[1]?.control.resolve({ status: "version-conflict" })
    await flushMicrotasks()
    expect(ctx.double.reads).toHaveLength(2)
    ctx.double.reads[1]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_2,
        baseRevision: 7,
        updatedAt: T2,
        changes: {
          ...NO_CHANGES,
          roadmap: { title: { base: "NHS Wales App", value: "Other tab" } },
        },
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 0, changed: false },
      },
    })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "newer-scratch",
      editingHeld: true,
    })
  })

  it("auto-resumes a versioned DELETE after 401 when the same person returns (D10)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Sync an edit, then undo it to trigger a versioned auto-DELETE.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Temporary" }),
    )
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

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

    // Same person returns -> versioned DELETE auto-resumes with expectedVersion: VERSION_1.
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

  it("NEVER auto-resumes an interrupted Save, Publish-with-changes, or unconditional 1A6 DELETE after 401, and refuses a different person (D10)", async () => {
    // 1. Interrupted Save on 401 -> same-person reconnect does NOT replay POST .../save.
    const saveCtx = setup()
    await hydrateAbsent(saveCtx)
    saveCtx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Saved edit" }),
    )
    await flushMicrotasks()
    saveCtx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    const saveAttempt = saveCtx.controller.save()
    await flushMicrotasks()
    saveCtx.double.saves[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(saveAttempt).rejects.toMatchObject({ kind: "unauthenticated" })
    expect(saveCtx.controller.getSnapshot().phase).toBe("unauthenticated")

    saveCtx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(saveCtx.double.saves).toHaveLength(1)
    expect(saveCtx.double.writes).toHaveLength(1)
    expect(saveCtx.controller.getSnapshot().phase).toBe("synced")

    // 2. Interrupted Publish-with-changes carrying lastUpdated overwrite on 401 ->
    //    same-person reconnect cleans up transient lastUpdated via versioned DELETE
    //    but NEVER replays POST .../save-and-publish!
    const pubCtx = setup()
    await hydrateAbsent(pubCtx)
    const pubAttempt = pubCtx.controller.publishWithChanges({
      today: "2026-12-18",
    })
    await flushMicrotasks()
    pubCtx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()
    pubCtx.double.saves[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(pubAttempt).rejects.toMatchObject({ kind: "unauthenticated" })

    pubCtx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(pubCtx.double.saves).toHaveLength(1)
    expect(pubCtx.double.discards).toHaveLength(1)
    expect(pubCtx.double.discards[0]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })

    // 3. Interrupted unconditional 1A6 DELETE on 401 -> same-person reconnect returns
    //    to 1A6 (unreadable) and NEVER replays unconditional DELETE!
    const unreadableCtx = setup()
    const hyd = unreadableCtx.controller.hydrate(roadmap, items)
    unreadableCtx.double.reads[0]?.control.resolve({ status: "unreadable" })
    await hyd
    const delAttempt = unreadableCtx.controller.discardUnreadable()
    await flushMicrotasks()
    unreadableCtx.double.discards[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await expect(delAttempt).rejects.toMatchObject({ kind: "unauthenticated" })

    unreadableCtx.controller.resumeForPerson(PERSON_1)
    await flushMicrotasks()
    expect(unreadableCtx.double.discards).toHaveLength(1)
    expect(unreadableCtx.controller.getSnapshot()).toMatchObject({
      phase: "unreadable",
      editingHeld: true,
    })

    // 4. Different person signing in detaches instead of resuming.
    const mismatchCtx = setup()
    await hydrateAbsent(mismatchCtx)
    mismatchCtx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "P1 edit" }),
    )
    await flushMicrotasks()
    mismatchCtx.double.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    mismatchCtx.controller.resumeForPerson(PERSON_2)
    await flushMicrotasks()
    expect(mismatchCtx.double.writes).toHaveLength(1)
    expect(mismatchCtx.controller.getSnapshot()).toMatchObject({
      phase: "idle",
      version: null,
    })
  })

  it("detaches before local discard on lifecycle let-go (including stale-list Admin self-unassignment), sends zero DELETE, and ignores late PUT/GET/Save answers (D15)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    // Start a PUT, then queue an edit behind it so a naive controller would restart the queue.
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "In-flight edit" }),
    )
    await flushMicrotasks()
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { vision: "Queued behind PUT" }),
    )
    expect(ctx.double.writes).toHaveLength(1)

    // Detach first (as HeldState.discard and useLeadWrite do), then discard store.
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

    // Late PUT answer arrives from the earlier generation -> completely ignored!
    ctx.double.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [{ id: PENDING_TAG_1, en: "Stale tag", cy: "" }],
      resolvedTags: [],
    })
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

  it("also ignores late answers when WriteHoldStore marks the tenant/session let go, and settles pending Save/Discard cleanly on detach (D15)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)

    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Before writeHold let-go" }),
    )
    await flushMicrotasks()
    const savePromise = ctx.controller.save()
    await flushMicrotasks()

    // Detach settles queued Save cleanly with { status: "let-go" } (no hang).
    ctx.controller.detach()
    await expect(savePromise).resolves.toEqual({ status: "let-go" })
    // Late rejection from the old PUT never becomes an unhandled rejection.
    ctx.double.writes[0]?.control.reject(new AppError("network"))
    await flushMicrotasks()

    // Re-hydrate in a fresh generation, start a PUT, then let go via WriteHoldStore alone.
    const reHydrate = ctx.controller.hydrate(roadmap, items)
    ctx.double.reads[1]?.control.resolve({ status: "absent" })
    await reHydrate
    ctx.store.update(roadmap.id, (c) =>
      editRoadmap(c, roadmap, { title: "Stamped write" }),
    )
    await flushMicrotasks()
    ctx.writeHold.discardTenant("dhcw")

    ctx.double.writes[1]?.control.resolve({
      status: "written",
      version: VERSION_2,
      updatedAt: T2,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    expect(ctx.controller.getSnapshot().version).toBeNull()
    expect(ctx.double.discards).toHaveLength(0)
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
    ctx.double.reads[0]?.control.resolve({
      status: "loaded",
      scratch: {
        version: VERSION_1,
        baseRevision: 7,
        updatedAt: T1,
        changes: { ...NO_CHANGES, items: [dormant], removals: [removal] },
        pendingTags: [],
        resolvedTags: [],
        reconciliation: { droppedOrphanCount: 0, changed: false },
      },
    })
    await hydrating

    // Undoing the removal sends PUT preserving the revealed item2 edit.
    ctx.store.update(roadmap.id, (c) => undoRemoval(c, removal))
    await flushMicrotasks()
    expect(ctx.double.writes).toHaveLength(1)
    expect(ctx.double.writes[0]?.input).toMatchObject({
      expectedVersion: VERSION_1,
      changes: { ...NO_CHANGES, items: [dormant], removals: [] },
    })
  })
})
