import { act } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { connected } from "@/test/connected-state"
import { flushMicrotasks } from "@/test/deferred"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "./pending-changes"
import {
  createControlledScratchRepository,
  hydrateControllerAbsent,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  written,
} from "./testing/controlled-scratch-repository"

const roadmap = createTestRoadmap("producta", "Product A", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  canEdit: true,
})

/** Dispatches the browser's `beforeunload`: whether something asked to stay. */
function leave(): boolean {
  const event = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe("PendingChangesProvider: leaving the tab (S8, STY-112 D12, STY-198 S1)", () => {
  it("asks nothing once the changes are discarded just before the tab leaves, before React re-renders", () => {
    const { heldState } = renderHookWithProviders(() => null, {
      authMode: "api",
      authState: apiConnected(),
    })
    act(() => {
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
        )
    })
    expect(leave()).toBe(true)

    // As accepting an invitation does: discard, then leave at once (D12).
    heldState.discard("sign-out")

    expect(leave()).toBe(false)
  })

  it("in API mode, wires beforeunload to scratchSync unsynced work and stops warning once synced (STY-198 S1)", async () => {
    const scratchDouble = createControlledScratchRepository()
    const { heldState } = renderHookWithProviders(() => null, {
      authMode: "api",
      authState: apiConnected(),
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    })

    const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
    await act(async () => {
      await hydrateControllerAbsent(controller, scratchDouble, roadmap, [])
    })
    expect(leave()).toBe(false)

    // Local edit starts in-flight PUT -> warns on beforeunload.
    await act(async () => {
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Synced title" }),
        )
      await flushMicrotasks()
    })
    expect(leave()).toBe(true)

    // Once synced to server scratch -> closing tab proceeds cleanly with no warning.
    await act(async () => {
      scratchDouble.writes[0]?.control.resolve(
        written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
      )
      await flushMicrotasks()
    })
    expect(leave()).toBe(false)
  })

  it("keeps Google Sheets mode beforeunload warning unchanged whenever any change is pending (STY-198 S1, S4)", () => {
    const { heldState } = renderHookWithProviders(() => null, {
      authMode: "sheets",
      authState: connected,
    })
    expect(leave()).toBe(false)

    act(() => {
      heldState.pendingChanges
        .storeFor(null)
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Sheets edit" }),
        )
    })
    expect(leave()).toBe(true)

    act(() => {
      heldState.pendingChanges.storeFor(null).discardAll()
    })
    expect(leave()).toBe(false)
  })
})
