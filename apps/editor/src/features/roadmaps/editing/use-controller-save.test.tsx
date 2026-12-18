import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { useRoadmapItems } from "../hooks/use-roadmap-items"
import { useRoadmaps } from "../hooks/use-roadmaps"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { expectWriteHold } from "../testing/write-hold"
import { editRoadmap } from "./pending-changes"
import { usePendingChangesStore } from "./pending-changes-context"
import {
  createControlledScratchRepository,
  loaded,
  saved,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  SCRATCH_TEST_VERSION_2,
  syncRoadmapEdit,
} from "./testing/controlled-scratch-repository"
import {
  type ControllerSaveResult,
  useControllerSave,
} from "./use-controller-save"

const SNAPSHOT_1 = "0190f1c2-0000-7000-8000-000000000071"
const SNAPSHOT_2 = "0190f1c2-0000-7000-8000-000000000072"
const PRIOR_PUB = "0190f1c2-0000-7000-8000-000000000070"

const roadmap = createTestRoadmap("producta", "Product A roadmap", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  published: true,
  canEdit: true,
  canPublish: true,
  draftStatus: {
    latestSnapshotId: PRIOR_PUB,
    publication: {
      snapshotId: PRIOR_PUB,
      publishedAt: "2026-12-17T09:00:00Z",
    },
    hasUnpublishedChanges: false,
  },
})

const item1 = createTestRoadmapItem("Online booking", {
  id: "0190f1c2-0000-7000-8000-0000000000a1",
})

async function renderSaveHarness(initialRoadmap = roadmap) {
  const scratchDouble = createControlledScratchRepository()
  const base = createInMemoryRoadmapRepository([initialRoadmap], {
    [initialRoadmap.id]: [item1],
  })
  const rendered = renderHookWithProviders(
    () => ({
      runSave: useControllerSave(initialRoadmap),
      store: usePendingChangesStore(),
      roadmaps: useRoadmaps(),
      items: useRoadmapItems(initialRoadmap.id),
    }),
    {
      authMode: "api",
      authState: apiConnected(),
      scope: () => "dhcw",
      repositoryFor: () => base,
      scratchRepositoryFor: () => scratchDouble.repository,
    },
  )

  await waitFor(() => {
    expect(rendered.result.current.roadmaps.data).toBeDefined()
    expect(rendered.result.current.items.data).toBeDefined()
  })

  const controller = rendered.heldState.scratchSync.controllerFor(
    "dhcw",
    initialRoadmap.id,
  )
  if (!controller) throw new Error("Expected scratch sync controller")
  await act(async () => {
    await syncRoadmapEdit(
      controller,
      scratchDouble,
      rendered.result.current.store,
      initialRoadmap,
      (changes) =>
        editRoadmap(changes, initialRoadmap, { title: "Updated draft title" }),
      { items: [item1] },
    )
  })

  return { ...rendered, base, scratchDouble, controller }
}

describe("useControllerSave — saveDraft, replay provenance and post-Refresh let-go guard (STY-227 S1–S2, STY-187 D7, D9, D11)", () => {
  it("runs mode: 'save-draft' with note, surfaces fresh roadmap and replayed flag, and opens a 'draft' WriteHold on failed read-back", async () => {
    const { result, base, scratchDouble, controller, queryClient, heldState } =
      await renderSaveHarness()
    const onDeferredSettled = vi.fn()

    const savedRoadmap = createTestRoadmap("producta", "Updated draft title", {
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

    // Back-date the initial list read so a failed post-save refetch reports readBack=false
    // without relying on wall-clock pauses.
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [roadmap], {
      updatedAt: 1,
    })
    const listSpy = vi
      .spyOn(base, "listRoadmaps")
      .mockRejectedValue(new AppError("network"))

    let saving: Promise<ControllerSaveResult> = Promise.resolve({
      kind: "let-go",
    })
    act(() => {
      saving = result.current.runSave({
        controller,
        mode: "save-draft",
        note: "Draft note for board review",
        removeStoreOnNotFound: true,
        writeLabel: () => "draft",
        onDeferredSettled,
      })
    })

    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    expect(scratchDouble.saves).toHaveLength(0)
    expect(scratchDouble.draftSaves[0]?.input).toMatchObject({
      scratchVersion: SCRATCH_TEST_VERSION_1,
      note: "Draft note for board review",
    })

    let outcome: ControllerSaveResult | undefined
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve(
        saved(savedRoadmap, { replayed: true }),
      )
      outcome = await saving
    })

    expect(outcome).toEqual({
      kind: "saved",
      public: true,
      roadmap: savedRoadmap,
      replayed: true,
      deferred: true,
    })
    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      write: "draft",
      landed: true,
    })
    await expectWriteHold("Your changes were saved to the shared draft")
    expect(onDeferredSettled).not.toHaveBeenCalled()

    listSpy.mockRestore()
    await act(async () => {
      heldState.writeHold.release(
        heldState.writeHold.getSnapshot()?.writes ?? 0,
      )
      await Promise.resolve()
    })
    expect(onDeferredSettled).toHaveBeenCalledWith(true)
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      false,
    )
  })

  it("holds writes on unconfirmed saveDraft and runs GET .../scratch only after Refresh succeeds in the live scope (STY-187 D11)", async () => {
    const user = userEvent.setup()
    const { result, scratchDouble, controller } = await renderSaveHarness()

    let saving: Promise<ControllerSaveResult> = Promise.resolve({
      kind: "let-go",
    })
    act(() => {
      saving = result.current.runSave({
        controller,
        mode: "save-draft",
        removeStoreOnNotFound: true,
        writeLabel: () => "draft",
        onDeferredSettled: vi.fn(),
      })
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })

    let outcome: ControllerSaveResult | undefined
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
      outcome = await saving
    })
    expect(outcome).toEqual({ kind: "unconfirmed" })

    const hold = await expectWriteHold(
      "Your changes may have been saved to the shared draft",
    )
    // No premature GET .../scratch before the user refreshes the hold.
    expect(scratchDouble.reads).toHaveLength(1)

    await user.click(within(hold).getByRole("button", { name: "Refresh" }))

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
      expect(scratchDouble.reads).toHaveLength(2)
    })

    await act(async () => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
        false,
      )
      expect(controller.getSnapshot()).toMatchObject({
        phase: "synced",
        version: null,
      })
    })
  })

  it.each([
    [
      "person-mismatch (WriteHoldStore.discardAll)",
      (
        discard: (
          reason: "person-mismatch" | "tenant-removed",
          tenant?: string,
        ) => void,
      ) => {
        discard("person-mismatch")
      },
    ],
    [
      "tenant-removed (WriteHoldStore.discardTenant)",
      (
        discard: (
          reason: "person-mismatch" | "tenant-removed",
          tenant?: string,
        ) => void,
      ) => {
        discard("tenant-removed", "dhcw")
      },
    ],
  ])(
    "never calls GET .../scratch after WriteHold settles on %s so another person's scratch is never adopted (STY-187 D11, STY-227 S2)",
    async (_label, triggerDiscard) => {
      const { result, scratchDouble, controller, heldState, queryClient } =
        await renderSaveHarness()

      let saving: Promise<ControllerSaveResult> = Promise.resolve({
        kind: "let-go",
      })
      act(() => {
        saving = result.current.runSave({
          controller,
          mode: "save-draft",
          removeStoreOnNotFound: true,
          writeLabel: () => "draft",
          onDeferredSettled: vi.fn(),
        })
      })
      await waitFor(() => {
        expect(scratchDouble.draftSaves).toHaveLength(1)
      })

      await act(async () => {
        scratchDouble.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
        await saving
      })
      await expectWriteHold(
        "Your changes may have been saved to the shared draft",
      )
      expect(scratchDouble.reads).toHaveLength(1)

      // Even if a new person's roadmap + items are immediately seeded in cache under the
      // same tenant key, letting go via person-mismatch or tenant-removed must never fire
      // the post-Refresh GET .../scratch check.
      await act(async () => {
        triggerDiscard((reason, tenant) => {
          if (reason === "person-mismatch") {
            heldState.discard("person-mismatch")
          } else {
            heldState.discard("tenant-removed", tenant ?? "dhcw")
          }
        })
        queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
          createTestRoadmap("producta", "Person B roadmap", {
            itemsLocation: roadmap.itemsLocation,
          }),
        ])
        queryClient.setQueryData(roadmapKeysFor("dhcw").items(roadmap.id), [
          item1,
        ])
        await Promise.resolve()
      })

      expect(screen.queryByRole("alertdialog")).toBeNull()
      expect(scratchDouble.reads).toHaveLength(1)
    },
  )

  it("returns handled-by-controller without opening WriteHold on first-attempt version-conflict (1A3 stale-tab recovery)", async () => {
    const { result, scratchDouble, controller, heldState } =
      await renderSaveHarness()

    let saving: Promise<ControllerSaveResult> = Promise.resolve({
      kind: "let-go",
    })
    act(() => {
      saving = result.current.runSave({
        controller,
        mode: "save-draft",
        removeStoreOnNotFound: true,
        writeLabel: () => "draft",
        onDeferredSettled: vi.fn(),
      })
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })

    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve({
        status: "version-conflict",
      })
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })

    let outcome: ControllerSaveResult | undefined
    await act(async () => {
      scratchDouble.reads[1]?.control.resolve(
        loaded({
          version: SCRATCH_TEST_VERSION_2,
          updatedAt: SCRATCH_TEST_TIME_1 + 1000,
          changes: {
            ...NO_CHANGES,
            roadmap: {
              title: { base: "Product A roadmap", value: "Other tab title" },
            },
          },
        }),
      )
      outcome = await saving
    })

    expect(outcome).toEqual({ kind: "handled-by-controller" })
    expect(heldState.writeHold.getSnapshot()).toBeNull()
    expect(controller.getSnapshot()).toMatchObject({
      phase: "stale-conflict",
      conflictServerState: "newer-scratch",
    })
  })

  it("treats an earlier consumed save-draft as fulfilling save-draft while not fulfilling save-and-publish", async () => {
    const unpublished = createTestRoadmap("producta", "Product A roadmap", {
      itemsLocation: roadmap.itemsLocation,
      published: false,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAPSHOT_2,
        publication: null,
        hasUnpublishedChanges: true,
      },
    })
    const { result, scratchDouble, controller } =
      await renderSaveHarness(unpublished)

    // First saveDraft settles unconfirmed.
    let first: Promise<ControllerSaveResult> = Promise.resolve({
      kind: "let-go",
    })
    act(() => {
      first = result.current.runSave({
        controller,
        mode: "save-draft",
        removeStoreOnNotFound: true,
        writeLabel: () => "draft",
        onDeferredSettled: vi.fn(),
      })
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
      await first
    })

    // Retrying with mode: "save-and-publish" finds the earlier save-draft consumed ->
    // beforeReadBack must NOT run because the earlier save-draft did not publish.
    const beforeReadBack = vi.fn()
    let second: Promise<ControllerSaveResult> = Promise.resolve({
      kind: "let-go",
    })
    act(() => {
      second = result.current.runSave({
        controller,
        mode: "save-and-publish",
        removeStoreOnNotFound: true,
        beforeReadBack,
        writeLabel: () => "published",
        onDeferredSettled: vi.fn(),
      })
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })

    let outcome: ControllerSaveResult | undefined
    await act(async () => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
      outcome = await second
    })

    expect(outcome).toMatchObject({
      kind: "already-saved",
      mode: "save-draft",
      public: false,
      deferred: false,
    })
    expect(beforeReadBack).not.toHaveBeenCalled()
  })
})
