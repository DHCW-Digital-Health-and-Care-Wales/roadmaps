import { act, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { useRoadmapItems } from "../hooks/use-roadmap-items"
import { useRoadmaps } from "../hooks/use-roadmaps"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { usePendingChangesStore } from "./pending-changes-context"
import {
  createControlledScratchRepository,
  saved,
  written,
} from "./testing/controlled-scratch-repository"
import {
  PUBLISH_TEST_CHANGES as CHANGES,
  publishTestRoadmap as roadmap,
  twoTenantSession as both,
} from "./testing/publish-fixtures"
import { usePublish } from "./use-publish"

describe("usePublish via ScratchSyncController in API mode (STY-186 D9, D18)", () => {
  const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
  const T1 = Date.parse("2026-12-18T10:00:00.000Z")

  async function renderControllerPublish(
    published = true,
    options?: {
      readonly onSaved?: (() => void) | undefined
      readonly observeList?: boolean | undefined
    },
  ) {
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository([
      { ...roadmap, published },
    ])
    const repoPublishSpy = vi.spyOn(repository, "publishRoadmapChanges")
    interface SubjectResult {
      readonly roadmaps: ReturnType<typeof useRoadmaps> | undefined
      readonly publish: ReturnType<typeof usePublish>
      readonly store: ReturnType<typeof usePendingChangesStore>
    }
    const useWithList = (): SubjectResult => ({
      roadmaps: useRoadmaps(),
      publish: usePublish({ ...roadmap, published }, options),
      store: usePendingChangesStore(),
    })
    const useWithoutList = (): SubjectResult => ({
      roadmaps: undefined,
      publish: usePublish({ ...roadmap, published }, options),
      store: usePendingChangesStore(),
    })
    const rendered = renderHookWithProviders(
      options?.observeList ? useWithList : useWithoutList,
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw" ? scratchDouble.repository : null,
        scope: () => "dhcw",
      },
    )
    if (options?.observeList) {
      await waitFor(() => {
        expect(rendered.result.current.roadmaps?.data).toBeDefined()
      })
    }
    const controller = rendered.heldState.scratchSync.controllerFor(
      "dhcw",
      roadmap.id,
    )
    if (!controller) throw new Error("Expected scratch sync controller")
    const hydrating = controller.hydrate({ ...roadmap, published }, [])
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    await hydrating

    act(() => {
      rendered.result.current.store.update(roadmap.id, () => CHANGES)
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
    await waitFor(() => {
      expect(controller.getSnapshot().phase).toBe("synced")
      expect(controller.getSnapshot().version).toBe(VERSION_1)
    })
    return {
      ...rendered,
      scratchDouble,
      repository,
      repoPublishSpy,
      controller,
    }
  }

  const SNAP_PUBLISHED = "0190f1c2-0000-7000-8000-0000000000s1"
  const SNAP_SAVED = "0190f1c2-0000-7000-8000-0000000000s2"

  it("routes Save through ScratchSyncController.saveDraft with optional note and pins Publish now without auto-publishing (STY-187 S1, D6–D10)", async () => {
    const { result, scratchDouble, repoPublishSpy, controller } =
      await renderControllerPublish(true)

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish(undefined, "Clarified outpatient copy")
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    expect(scratchDouble.draftSaves[0]?.input).toMatchObject({
      scratchVersion: VERSION_1,
      note: "Clarified outpatient copy",
    })
    expect(scratchDouble.saveAndPublishes).toHaveLength(0)

    const savedRoadmap = {
      ...roadmap,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(savedRoadmap))
      await saving
    })

    expect(repoPublishSpy).not.toHaveBeenCalled()
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      false,
    )
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      pinnedPublish: {
        snapshotId: SNAP_SAVED,
        expectedPublishedSnapshotId: SNAP_PUBLISHED,
      },
    })
    expect(controller.getSnapshot().version).toBeNull()
  })

  it("omits pinnedPublish on replayed answers or when the saved snapshot is already published (STY-187 D9)", async () => {
    const { result, scratchDouble } = await renderControllerPublish(true)

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve(
        saved(
          {
            ...roadmap,
            published: true,
            draftStatus: {
              latestSnapshotId: SNAP_SAVED,
              publication: {
                snapshotId: SNAP_PUBLISHED,
                publishedAt: "2026-12-10T09:00:00Z",
              },
              hasUnpublishedChanges: true,
            },
          },
          { replayed: true },
        ),
      )
      await saving
    })

    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
    })

    // Converged save matching the already-published snapshot also omits pinnedPublish.
    act(() => {
      result.current.store.update(roadmap.id, () => CHANGES)
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    scratchDouble.writes[1]?.control.resolve(
      written("0190f1c2-0000-7000-8000-0000000000b9", T1 + 500),
    )
    await waitFor(() => {
      expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
        true,
      )
    })
    let secondSave: Promise<void> = Promise.resolve()
    act(() => {
      secondSave = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(2)
    })
    await act(async () => {
      scratchDouble.draftSaves[1]?.control.resolve(
        saved({
          ...roadmap,
          published: true,
          draftStatus: {
            latestSnapshotId: SNAP_PUBLISHED,
            publication: {
              snapshotId: SNAP_PUBLISHED,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: false,
          },
        }),
      )
      await secondSave
    })

    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
    })
  })

  it("pins Publish now when a save converges against an unpublished co-lead draft (STY-187 D9)", async () => {
    const CO_LEAD_UNPUBLISHED = "0190f1c2-0000-7000-8000-0000000000s3"
    const { result, scratchDouble } = await renderControllerPublish(true)

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    await act(async () => {
      // Converged save: server deleted the scratch without minting a new snapshot,
      // returning the co-lead's unpublished latestSnapshotId ahead of publication.
      scratchDouble.draftSaves[0]?.control.resolve(
        saved({
          ...roadmap,
          published: true,
          draftStatus: {
            latestSnapshotId: CO_LEAD_UNPUBLISHED,
            publication: {
              snapshotId: SNAP_PUBLISHED,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      )
      await saving
    })

    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      pinnedPublish: {
        snapshotId: CO_LEAD_UNPUBLISHED,
        expectedPublishedSnapshotId: SNAP_PUBLISHED,
      },
    })
  })

  it("passes today for Mark as updated today without placing note in PUT scratch, shows co-lead text on refused conflict, and drops missing items", async () => {
    const booking = createTestRoadmapItem("Online booking", {
      id: "0190f1c2-0000-7000-8000-0000000000a1",
    })
    const { result, scratchDouble, queryClient } =
      await renderControllerPublish(true)
    const dhcwList = roadmapKeysFor("dhcw").list()
    queryClient.setQueryData(dhcwList, [roadmap])

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish("2026-12-18", "Note kept for retry")
    })
    // Transient lastUpdated triggers a PUT before POST .../save, never carrying note.
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    expect(
      scratchDouble.writes[1]?.input.changes.roadmap.lastUpdated,
    ).toMatchObject({ value: "2026-12-18", overwrite: true })
    expect(JSON.stringify(scratchDouble.writes[1]?.input)).not.toContain(
      "Note kept for retry",
    )
    scratchDouble.writes[1]?.control.resolve(
      written("0190f1c2-0000-7000-8000-0000000000b2", T1 + 1000),
    )

    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    expect(scratchDouble.draftSaves[0]?.input.note).toBe("Note kept for retry")
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve({
        status: "refused",
        conflicts: [
          {
            subject: "roadmap",
            field: "title",
            base: "Product A roadmap",
            pending: "Product A",
            current: "Co-lead title",
          },
        ],
        missingItems: [
          {
            item: booking,
            position: 0,
            fields: { title: { base: "Online booking", value: "Edited" } },
          },
        ],
      })
      await saving
    })

    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "refused",
      conflicts: [
        {
          subject: "roadmap",
          field: "title",
          base: "Product A roadmap",
          pending: "Product A",
          current: "Co-lead title",
        },
      ],
      removed: [{ item: booking, position: 0 }],
    })
  })

  it.each(["save-draft", "save-and-publish"] as const)(
    "keeps the changes and the save's inputs when %s is refused at the tenant's tag limit, and says which tags (CHO-082 S2)",
    async (mode) => {
      const onSaved = vi.fn()
      const { result, scratchDouble } = await renderControllerPublish(true, {
        onSaved,
      })
      const saves =
        mode === "save-draft"
          ? scratchDouble.draftSaves
          : scratchDouble.saveAndPublishes
      const overLimit = [{ en: "Too many", cy: "" }]
      const item = { en: "New card", cy: "" }
      const tags = [{ en: "Retired", cy: "" }]

      let saving: Promise<void> = Promise.resolve()
      act(() => {
        saving = result.current.publish(undefined, "A note", mode)
      })
      await waitFor(() => {
        expect(saves).toHaveLength(1)
      })
      await act(async () => {
        saves[0]?.control.resolve({
          status: "tag-limit-reached",
          overLimit,
          retired: [{ itemId: null, title: item, tags, organisationIds: [] }],
        })
        await saving
      })

      const { changes, notices } = result.current.store.getSnapshot()
      expect(notices.get(roadmap.id)).toEqual({
        action: "draft",
        kind: "tag-limit-reached",
        overLimit,
        retired: [{ item, names: tags }],
      })
      expect(changes.get(roadmap.id)).toEqual(CHANGES)
      expect(onSaved).not.toHaveBeenCalled()
    },
  )

  it("defers settlement on WriteHold with draft label when read-back fails after Save and restores pinnedPublish on hold release", async () => {
    const { result, scratchDouble, queryClient, heldState } =
      await renderControllerPublish(true)

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    // Seed a failing list read in the query cache so readBackAfterWrite reports false.
    await queryClient
      .query({
        queryKey: roadmapKeysFor("dhcw").list(),
        queryFn: () => Promise.reject(new AppError("network")),
        retry: false,
      })
      .catch(() => undefined)

    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve(
        saved({
          ...roadmap,
          published: true,
          draftStatus: {
            latestSnapshotId: SNAP_SAVED,
            publication: {
              snapshotId: SNAP_PUBLISHED,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      )
      await saving
    })

    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      write: "draft",
      landed: true,
    })
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      true,
    )
    expect(result.current.store.getSnapshot().notices.size).toBe(0)

    await act(async () => {
      heldState.writeHold.release(
        heldState.writeHold.getSnapshot()?.writes ?? 0,
      )
      await Promise.resolve()
    })

    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      false,
    )
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      pinnedPublish: {
        snapshotId: SNAP_SAVED,
        expectedPublishedSnapshotId: SNAP_PUBLISHED,
      },
    })
  })

  it("runs STY-181 access recheck on 403 without duplicating a generic failure notice", async () => {
    const { result, scratchDouble, queryClient, authClient, controller } =
      await renderControllerPublish(true)
    const assignmentsKey = assignmentKeysFor("dhcw")
    queryClient.setQueryData(assignmentsKey, {
      assignments: [],
      assignableMembers: [],
    })

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish()
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })

    await act(async () => {
      scratchDouble.draftSaves[0]?.control.reject(new AppError("forbidden"))
      await saving
    })

    expect(controller.getSnapshot().phase).toBe("forbidden")
    expect(queryClient.getQueryState(assignmentsKey)?.isInvalidated).toBe(true)
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalledOnce()
    // 1A4 controller alert carries the recovery message; no duplicate PublishOutcomeNotice.
    expect(result.current.store.getSnapshot().notices.size).toBe(0)
  })

  it("saves and publishes atomically via POST .../save-and-publish, patches the list to 3A1, clears inputs and shows the 2B4 notice (STY-217)", async () => {
    const onSaved = vi.fn()
    const { result, scratchDouble, queryClient } =
      await renderControllerPublish(false, { onSaved })
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
      { ...roadmap, published: false },
    ])

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish(
        "2026-12-18",
        "Public Q1 release",
        "save-and-publish",
      )
    })

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    scratchDouble.writes[1]?.control.resolve(
      written("0190f1c2-0000-7000-8000-0000000000b9", T1 + 1000),
    )

    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    expect(scratchDouble.draftSaves).toHaveLength(0)
    expect(scratchDouble.saveAndPublishes[0]?.input).toMatchObject({
      note: "Public Q1 release",
    })

    const freshPublished = createTestRoadmap("producta", "Product A", {
      itemsLocation: roadmap.itemsLocation,
      published: true,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_SAVED,
          publishedAt: "2026-12-18T11:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    })
    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.resolve(saved(freshPublished))
      await saving
    })

    expect(onSaved).toHaveBeenCalledOnce()
    expect(queryClient.getQueryData(roadmapKeysFor("dhcw").list())).toEqual([
      freshPublished,
    ])
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      savedAndPublished: true,
    })
  })

  it("fails closed with zero HTTP calls when save-and-publish is invoked without canPublish (ADR-019, STY-217)", async () => {
    const nonPublisher = createTestRoadmap("producta", "Product A roadmap", {
      published: false,
      canEdit: true,
      canPublish: false,
    })
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository([nonPublisher])
    const rendered = renderHookWithProviders(
      () => ({
        publish: usePublish(nonPublisher),
        store: usePendingChangesStore(),
        items: useRoadmapItems(nonPublisher.id),
      }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scratchRepositoryFor: () => scratchDouble.repository,
        scope: () => "dhcw",
      },
    )
    const controller = rendered.heldState.scratchSync.controllerFor(
      "dhcw",
      nonPublisher.id,
    )
    if (!controller) throw new Error("Expected scratch sync controller")
    const hydrating = controller.hydrate(nonPublisher, [])
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    await hydrating
    act(() => {
      rendered.result.current.store.update(nonPublisher.id, () => CHANGES)
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    scratchDouble.writes[0]?.control.resolve(
      written("0190f1c2-0000-7000-8000-0000000000b1", T1),
    )
    await waitFor(() => {
      expect(controller.getSnapshot().phase).toBe("synced")
    })

    await act(async () => {
      await rendered.result.current.publish(
        undefined,
        "Blocked",
        "save-and-publish",
      )
    })

    expect(scratchDouble.saveAndPublishes).toHaveLength(0)
    expect(scratchDouble.draftSaves).toHaveLength(0)
    expect(rendered.result.current.store.getSnapshot().notices.size).toBe(0)
  })

  it("holds WriteHold with write='published' on save-and-publish read-back failure and emits 2B4 on release (STY-217)", async () => {
    const onSaved = vi.fn()
    const { result, scratchDouble, queryClient, heldState } =
      await renderControllerPublish(false, { onSaved })

    let saving: Promise<void> = Promise.resolve()
    act(() => {
      saving = result.current.publish(undefined, null, "save-and-publish")
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    await queryClient
      .query({
        queryKey: roadmapKeysFor("dhcw").list(),
        queryFn: () => Promise.reject(new AppError("network")),
        retry: false,
      })
      .catch(() => undefined)

    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.resolve(
        saved({
          ...roadmap,
          published: true,
          draftStatus: {
            latestSnapshotId: SNAP_SAVED,
            publication: {
              snapshotId: SNAP_SAVED,
              publishedAt: "2026-12-18T11:00:00Z",
            },
            hasUnpublishedChanges: false,
          },
        }),
      )
      await saving
    })

    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      write: "published",
      landed: true,
    })
    expect(onSaved).not.toHaveBeenCalled()

    await act(async () => {
      heldState.writeHold.release(
        heldState.writeHold.getSnapshot()?.writes ?? 0,
      )
      await Promise.resolve()
    })

    expect(onSaved).toHaveBeenCalledOnce()
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "published",
      savedAndPublished: true,
    })
  })

  it("emits snapshot-unreadable and publish-only forbidden failure notices on save-and-publish (STY-217)", async () => {
    const { result, scratchDouble, repository } =
      await renderControllerPublish(true)

    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.publish(undefined, null, "save-and-publish")
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.resolve({
        status: "snapshot-unreadable",
      })
      await first
    })
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "snapshot-unreadable",
    })

    repository.coLead((roadmaps) => {
      const target = roadmaps.find((each) => each.id === roadmap.id)
      if (target) target.canPublish = false
    })
    let second: Promise<void> = Promise.resolve()
    act(() => {
      second = result.current.publish(undefined, null, "save-and-publish")
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(2)
    })
    await act(async () => {
      scratchDouble.saveAndPublishes[1]?.control.reject(
        new AppError("forbidden", { status: 403 }),
      )
      await second
    })
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "failed",
      error: "forbidden",
      savedAndPublished: true,
    })
  })

  it("warns that nothing was published and pins Publish now… when save-and-publish recovers an earlier 502 save-draft (STY-217)", async () => {
    const onSaved = vi.fn()
    const { result, scratchDouble, repository } = await renderControllerPublish(
      true,
      { onSaved, observeList: true },
    )

    // 1. Initial save-draft commits on the server, returns 502, and read-back also fails so
    //    the pending edits stay visible for retry.
    const listSpy = vi
      .spyOn(repository, "listRoadmaps")
      .mockRejectedValue(new AppError("network", { status: 502 }))
    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.publish(undefined, "Draft note", "save-draft")
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.reject(
        new AppError("network", { status: 502 }),
      )
      await first
    })
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      true,
    )

    // 2. Connectivity returns; server now holds the saved unpublished draft snapshot.
    const savedUnpublished = createTestRoadmap("producta", "Updated", {
      itemsLocation: roadmap.itemsLocation,
      published: true,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-17T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })
    listSpy.mockResolvedValue([savedUnpublished])

    // 3. Lead retries through Save and publish: controller discovers scratch is absent
    //    (consumed by earlier save-draft), settles edits, and returns already-saved.
    let second: Promise<void> = Promise.resolve()
    act(() => {
      second = result.current.publish(
        undefined,
        "Draft note",
        "save-and-publish",
      )
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    await act(async () => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
      await second
    })

    expect(scratchDouble.saveAndPublishes).toHaveLength(0)
    expect(onSaved).toHaveBeenCalledOnce()
    expect(result.current.store.getSnapshot().notices.get(roadmap.id)).toEqual({
      action: "draft",
      kind: "saved-not-published",
      pinnedPublish: {
        snapshotId: SNAP_SAVED,
        expectedPublishedSnapshotId: SNAP_PUBLISHED,
      },
    })
    listSpy.mockRestore()
  })
})
