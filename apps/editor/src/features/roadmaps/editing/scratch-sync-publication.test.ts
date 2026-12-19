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
  PERSON_1,
  T2,
  roadmap,
  items,
  setup,
  hydrateAbsent,
  syncTitle,
} from "./testing/scratch-sync-harness"

describe("ScratchSyncController — standalone publish and unpublish", () => {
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
