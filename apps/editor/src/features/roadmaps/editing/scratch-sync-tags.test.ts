import { describe, expect, it } from "vitest"

import { removeItem } from "@/domain/roadmap/item-removal"
import { addNewItem } from "@/domain/roadmap/new-item"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"

import { editItem, editRoadmap } from "./pending-changes"
import {
  VERSION_1,
  VERSION_2,
  T1,
  loaded,
  saved,
  written,
  PENDING_TAG_1,
  EXISTING_TAG_ID,
  NEW_ITEM_ID,
  TAG_CARERS,
  T2,
  roadmap,
  item1,
  item2,
  items,
  setup,
  hydrateAbsent,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — private tag identity and Save resolution", () => {
  const SNAPSHOT_1 = "0190f1c2-0000-7000-8000-000000000091"
  const PRIOR_PUB = "0190f1c2-0000-7000-8000-000000000090"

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
      status: "refused",
      resolved: [],
      retired: [{ en: "Existing Tag", cy: "" }],
      overLimit: [],
    })
    await expect(retiredSave).resolves.toEqual({
      status: "not-listed",
      unlisted: {
        fields: [],
        items: [
          {
            itemId: NEW_ITEM_ID,
            title: { en: "New card", cy: "" },
            tags: [{ en: "Existing Tag", cy: "" }],
            organisationIds: [],
          },
        ],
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

  it("names only the items newly given a retired tag, not one that holds it already nor one removed (STY-271 S3)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    ctx.store.update(roadmap.id, (c) => {
      // Holds Patients in the shared draft.
      let next = editItem(c, undefined, item1, 0, { tags: "Patients, Online" })
      next = editItem(next, undefined, item2, 1, { tags: "Patients" })
      next = removeItem(next, item2, 1)
      return addNewItem(
        next,
        { title: "New card", placement: "now", tags: "patients" },
        items,
        () => NEW_ITEM_ID,
      )
    })
    await flushMicrotasks()
    ctx.double.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    const saving = ctx.controller.saveDraft()
    await flushMicrotasks()
    const patients = { en: "patients", cy: "" }
    ctx.double.tagResolutions[0]?.control.resolve({
      status: "refused",
      resolved: [],
      retired: [patients],
      overLimit: [],
    })

    await expect(saving).resolves.toEqual({
      status: "not-listed",
      unlisted: {
        fields: [],
        items: [
          {
            itemId: NEW_ITEM_ID,
            title: { en: "New card", cy: "" },
            tags: [patients],
            organisationIds: [],
          },
        ],
      },
    })
  })

  it("refuses a Save whose new tags pass the tenant's limit, staying synced with every edit pending and writing back only the tag IDs resolved beside them (CHO-082 S2)", async () => {
    const ctx = setup()
    await hydrateAbsent(ctx)
    ctx.store.update(roadmap.id, (c) =>
      addNewItem(
        c,
        {
          title: "New card",
          placement: "now",
          tags: "Existing Tag, Too many, Retired",
        },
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
    const edits = ctx.store.getSnapshot().changes.get(roadmap.id)

    const saving = ctx.controller.saveDraft({ today: "2026-12-24" })
    await flushMicrotasks()
    const existing = { id: EXISTING_TAG_ID, en: "Existing Tag", cy: "Tag" }
    ctx.double.tagResolutions[0]?.control.resolve({
      status: "refused",
      resolved: [
        {
          requestedId: PENDING_TAG_1,
          requestedEn: "Existing Tag",
          tag: existing,
        },
      ],
      retired: [{ en: "Retired", cy: "" }],
      overLimit: [{ en: "Too many", cy: "" }],
    })

    await expect(saving).resolves.toEqual({
      status: "tag-limit-reached",
      overLimit: [{ en: "Too many", cy: "" }],
      retired: [
        {
          itemId: NEW_ITEM_ID,
          title: { en: "New card", cy: "" },
          tags: [{ en: "Retired", cy: "" }],
          organisationIds: [],
        },
      ],
    })
    await flushMicrotasks()
    expect(ctx.double.draftSaves).toHaveLength(0)
    expect(ctx.store.getSnapshot().changes.get(roadmap.id)).toEqual(edits)

    // The write-back alone, without the date a Save would have marked.
    expect(ctx.double.writes).toHaveLength(2)
    expect(ctx.double.writes[1]?.input).toMatchObject({
      expectedVersion: VERSION_1,
      resolvedTags: [existing],
    })
    expect(ctx.double.writes[1]?.input.changes).toEqual(edits)
    ctx.double.writes[1]?.control.resolve(
      written(VERSION_2, T2, { resolvedTags: [existing] }),
    )
    await flushMicrotasks()
    expect(ctx.controller.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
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
})
