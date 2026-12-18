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
  type ControllerSaveRequest,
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

  const startSave = (
    overrides: Partial<Omit<ControllerSaveRequest, "controller">> = {},
  ): Promise<ControllerSaveResult> => {
    let saving: Promise<ControllerSaveResult> = Promise.resolve({
      kind: "let-go",
    })
    act(() => {
      saving = rendered.result.current.runSave({
        controller,
        mode: "save-draft",
        removeStoreOnNotFound: true,
        writeLabel: (saveMode) =>
          saveMode === "save-and-publish" ? "published" : "draft",
        onDeferredSettled: vi.fn(),
        ...overrides,
      })
    })
    return saving
  }

  return { ...rendered, base, scratchDouble, controller, startSave }
}

describe("useControllerSave — saveDraft, replay provenance and post-Refresh let-go guard (STY-227 S1–S2, STY-187 D7, D9, D11)", () => {
  it("runs mode: 'save-draft' with note, surfaces fresh roadmap and replayed flag, and opens a 'draft' WriteHold on failed read-back", async () => {
    const { result, base, scratchDouble, queryClient, heldState, startSave } =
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

    const saving = startSave({
      note: "Draft note for board review",
      onDeferredSettled,
    })

    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    expect(scratchDouble.saveAndPublishes).toHaveLength(0)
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
    // Even while read-back failed into WriteHold, the cached roadmap list already holds
    // the authoritative saved roadmap so header status cues update immediately (STY-228 S2).
    expect(queryClient.getQueryData(roadmapKeysFor("dhcw").list())).toEqual([
      savedRoadmap,
    ])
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
    expect(onDeferredSettled).toHaveBeenCalledWith({
      mode: "save-draft",
      public: true,
      roadmap: savedRoadmap,
      replayed: true,
    })
    expect(result.current.store.getSnapshot().changes.has(roadmap.id)).toBe(
      false,
    )
  })

  it("holds writes on unconfirmed saveDraft and runs GET .../scratch only after Refresh succeeds in the live scope (STY-187 D11)", async () => {
    const user = userEvent.setup()
    const { result, scratchDouble, controller, startSave } =
      await renderSaveHarness()

    const saving = startSave()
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
      (held: Awaited<ReturnType<typeof renderSaveHarness>>["heldState"]) => {
        held.writeHold.discardAll()
      },
    ],
    [
      "tenant-removed (WriteHoldStore.discardTenant)",
      (held: Awaited<ReturnType<typeof renderSaveHarness>>["heldState"]) => {
        held.writeHold.discardTenant("dhcw")
      },
    ],
  ])(
    "stops at scope.letGo() without calling recheckUnconfirmedSave or GET .../scratch after %s (STY-187 D11, STY-227 S2)",
    async (_label, discardHold) => {
      const { scratchDouble, controller, heldState, queryClient, startSave } =
        await renderSaveHarness()
      const recheckSpy = vi.spyOn(controller, "recheckUnconfirmedSave")

      const saving = startSave()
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

      // Discard the write hold directly (without detaching the controller) and seed a new
      // person's roadmap + items in cache so `!scope.letGo()` is proven in isolation.
      await act(async () => {
        discardHold(heldState)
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
      expect(recheckSpy).not.toHaveBeenCalled()
      expect(scratchDouble.reads).toHaveLength(1)
    },
  )

  it("returns handled-by-controller without opening WriteHold on first-attempt version-conflict (1A3 stale-tab recovery)", async () => {
    const { scratchDouble, controller, heldState, startSave } =
      await renderSaveHarness()

    const saving = startSave()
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

  it("reports already-saved with the earlier consumed save's mode", async () => {
    const { scratchDouble, startSave } = await renderSaveHarness()

    const first = startSave()
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    await act(async () => {
      scratchDouble.draftSaves[0]?.control.resolve({ status: "unconfirmed" })
      await first
    })

    const second = startSave({ mode: "save-and-publish" })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })

    let outcome: ControllerSaveResult | undefined
    await act(async () => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
      outcome = await second
    })

    expect(outcome).toEqual({
      kind: "already-saved",
      mode: "save-draft",
      public: false,
      deferred: false,
    })
  })

  it("opens WriteHold with write='published' on unconfirmed save-and-publish even for an unpublished roadmap (STY-217)", async () => {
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
    const { scratchDouble, heldState, startSave } =
      await renderSaveHarness(unpublished)

    const saving = startSave({ mode: "save-and-publish" })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })

    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.resolve({
        status: "unconfirmed",
      })
      await saving
    })

    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      write: "published",
      landed: false,
    })
  })

  it("returns snapshot-unreadable on save-and-publish without opening WriteHold (STY-217)", async () => {
    const { scratchDouble, heldState, startSave } = await renderSaveHarness()

    const saving = startSave({ mode: "save-and-publish" })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })

    let outcome: ControllerSaveResult | undefined
    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.resolve({
        status: "snapshot-unreadable",
      })
      outcome = await saving
    })

    expect(outcome).toEqual({ kind: "snapshot-unreadable" })
    expect(heldState.writeHold.getSnapshot()).toBeNull()
  })

  it("returns failed(forbidden) on save-and-publish 403 when canEdit still holds, and handled-by-controller when edit access also ended (STY-217)", async () => {
    const { base, scratchDouble, startSave } = await renderSaveHarness()

    // Publish-only revocation: refreshed roadmap still has canEdit=true, canPublish=false.
    base.coLead((roadmaps) => {
      const target = roadmaps.find((each) => each.id === roadmap.id)
      if (target) target.canPublish = false
    })

    const first = startSave({ mode: "save-and-publish" })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    let firstOutcome: ControllerSaveResult | undefined
    await act(async () => {
      scratchDouble.saveAndPublishes[0]?.control.reject(
        new AppError("forbidden", { status: 403 }),
      )
      firstOutcome = await first
    })
    expect(firstOutcome).toEqual({ kind: "failed", error: "forbidden" })

    // Full edit-access revocation: refreshed roadmap has canEdit=false.
    base.coLead((roadmaps) => {
      const target = roadmaps.find((each) => each.id === roadmap.id)
      if (target) {
        target.canEdit = false
        target.canPublish = false
      }
    })

    const second = startSave({ mode: "save-and-publish" })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(2)
    })
    let secondOutcome: ControllerSaveResult | undefined
    await act(async () => {
      scratchDouble.saveAndPublishes[1]?.control.reject(
        new AppError("forbidden", { status: 403 }),
      )
      secondOutcome = await second
    })
    expect(secondOutcome).toEqual({ kind: "handled-by-controller" })
  })
})
