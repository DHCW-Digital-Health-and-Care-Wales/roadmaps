import { act } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "./pending-changes"

const roadmap = createTestRoadmap("producta", "Product A")

/** Dispatches the browser's `beforeunload`: whether something asked to stay. */
function leave(): boolean {
  const event = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe("PendingChangesProvider: leaving the tab (S8, STY-112 D12)", () => {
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
})
