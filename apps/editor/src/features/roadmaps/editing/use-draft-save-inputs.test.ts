import { act, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { createDraftSessionStore } from "./draft-session-store"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"
import { useDraftSaveInputs } from "./use-draft-save-inputs"

function makeController(): ScratchSyncController {
  return {} as ScratchSyncController
}

function makeSnapshot(
  overrides: Partial<ScratchSyncSnapshot> = {},
): ScratchSyncSnapshot {
  return {
    phase: "synced",
    version: "v1",
    baseRevision: 1,
    updatedAt: null,
    unsyncedCount: 0,
    hasUnsyncedWork: false,
    editingHeld: false,
    error: null,
    conflictServerState: null,
    droppedOrphanCount: 0,
    staleCacheAfterUnconfirmedSave: false,
    pendingTags: [],
    resolvedTags: [],
    generation: 1,
    consumedUncertainSaves: 0,
    ...overrides,
  }
}

interface HookProps {
  readonly controller: ScratchSyncController | null
  readonly snapshot: ScratchSyncSnapshot | null
  readonly count: number
  readonly publishing: boolean
}

describe("useDraftSaveInputs (STY-187 D10)", () => {
  it("preserves note and Mark as updated today across re-renders and while saving, and clears via clear()", () => {
    const controller = makeController()
    const snapshot = makeSnapshot()
    const initialProps: HookProps = {
      controller,
      snapshot,
      count: 1,
      publishing: false,
    }
    const { result, rerender } = renderHook(
      (props: HookProps) =>
        useDraftSaveInputs(
          props.controller,
          props.snapshot,
          props.count,
          props.publishing,
        ),
      { initialProps },
    )

    act(() => {
      result.current.setNote("Board review")
      result.current.setMarkUpdated(true)
    })
    expect(result.current.note).toBe("Board review")
    expect(result.current.markUpdated).toBe(true)

    // Still preserved while a save is in flight even if pending count settles to 0 mid-save.
    rerender({ controller, snapshot, count: 0, publishing: true })
    expect(result.current.note).toBe("Board review")
    expect(result.current.markUpdated).toBe(true)

    act(() => {
      result.current.clear()
    })
    expect(result.current.note).toBe("")
    expect(result.current.markUpdated).toBe(false)
  })

  it.each<{
    readonly name: string
    readonly next: (
      controller: ScratchSyncController,
      snapshot: ScratchSyncSnapshot,
    ) => HookProps
  }>([
    {
      name: "controller generation bumps (detach, person-mismatch, tenant-removed, 403)",
      next: (controller, snapshot) => ({
        controller,
        snapshot: { ...snapshot, generation: snapshot.generation + 1 },
        count: 1,
        publishing: false,
      }),
    },
    {
      name: "consumedUncertainSaves bumps (post-Refresh unconfirmed save confirmed landed)",
      next: (controller, snapshot) => ({
        controller,
        snapshot: {
          ...snapshot,
          consumedUncertainSaves: snapshot.consumedUncertainSaves + 1,
        },
        count: 1,
        publishing: false,
      }),
    },
    {
      name: "controller instance changes (roadmap or tenant switch)",
      next: (_controller, snapshot) => ({
        controller: makeController(),
        snapshot,
        count: 1,
        publishing: false,
      }),
    },
    {
      name: "private edit count reaches zero while not publishing (Discard or undo last edit)",
      next: (controller, snapshot) => ({
        controller,
        snapshot,
        count: 0,
        publishing: false,
      }),
    },
  ])("clears note and Mark as updated today when $name", ({ next }) => {
    const controller = makeController()
    const snapshot = makeSnapshot()
    const initialProps: HookProps = {
      controller,
      snapshot,
      count: 1,
      publishing: false,
    }
    const { result, rerender } = renderHook(
      (props: HookProps) =>
        useDraftSaveInputs(
          props.controller,
          props.snapshot,
          props.count,
          props.publishing,
        ),
      { initialProps },
    )

    act(() => {
      result.current.setNote("Private draft note")
      result.current.setMarkUpdated(true)
    })
    expect(result.current.note).toBe("Private draft note")
    expect(result.current.markUpdated).toBe(true)

    rerender(next(controller, snapshot))
    expect(result.current.note).toBe("")
    expect(result.current.markUpdated).toBe(false)
  })

  it("restores save note and Mark as updated today across unmount/remount via DraftSessionStore while clearing on generation bump (STY-229 S8)", () => {
    const controller = makeController()
    const snapshot = makeSnapshot({ generation: 3 })
    const session = {
      store: createDraftSessionStore(),
      tenantSlug: "dhcw",
      roadmapId: "nhs-wales-app",
    }

    const first = renderHook(() =>
      useDraftSaveInputs(controller, snapshot, 1, false, session),
    )
    act(() => {
      first.result.current.setNote("Kept across snapshot visit")
      first.result.current.setMarkUpdated(true)
    })
    first.unmount()

    // Returning to the same roadmap draft with the same controller generation restores inputs.
    const second = renderHook(() =>
      useDraftSaveInputs(controller, snapshot, 1, false, session),
    )
    expect(second.result.current.note).toBe("Kept across snapshot visit")
    expect(second.result.current.markUpdated).toBe(true)
    second.unmount()

    // Returning after a controller generation bump starts clean.
    const third = renderHook(() =>
      useDraftSaveInputs(
        controller,
        { ...snapshot, generation: 4 },
        1,
        false,
        session,
      ),
    )
    expect(third.result.current.note).toBe("")
    expect(third.result.current.markUpdated).toBe(false)
  })
})
