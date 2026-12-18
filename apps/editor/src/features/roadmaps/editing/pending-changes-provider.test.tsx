import { act } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { connected } from "@/test/connected-state"
import { flushMicrotasks } from "@/test/deferred"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "./pending-changes"
import {
  createControlledScratchRepository,
  written,
} from "./testing/controlled-scratch-repository"

const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
const T1 = Date.parse("2026-12-18T10:00:00.000Z")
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

  it("in API mode, warns on beforeunload while syncing, failed, invalid or 403 tab-only, and stops warning once synced (STY-198 S1)", async () => {
    const scratchDouble = createControlledScratchRepository()
    const { heldState } = renderHookWithProviders(() => null, {
      authMode: "api",
      authState: apiConnected(),
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    })

    const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
    expect(controller).not.toBeNull()

    // Initial GET .../scratch loading must not trigger leave warning.
    const hydrating = controller?.hydrate(roadmap, [])
    expect(leave()).toBe(false)
    await act(async () => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
      await hydrating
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
      scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
      await flushMicrotasks()
    })
    expect(leave()).toBe(false)

    // Sync failure (1A2) -> warns again.
    await act(async () => {
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Failed title" }),
        )
      await flushMicrotasks()
      scratchDouble.writes[1]?.control.reject(new AppError("network"))
      await flushMicrotasks()
    })
    expect(leave()).toBe(true)

    // Non-retryable invalid sync (400/413/422) -> warns.
    await act(async () => {
      void controller?.retry()
      await flushMicrotasks()
      scratchDouble.writes[2]?.control.resolve({ status: "invalid" })
      await flushMicrotasks()
    })
    expect(leave()).toBe(true)

    // 403 access loss with stranded tab-only edits -> warns until discarded tab-only.
    await act(async () => {
      await controller?.syncAccess({ ...roadmap, canEdit: false }, [])
    })
    expect(leave()).toBe(true)

    await act(async () => {
      await controller?.discard()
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
