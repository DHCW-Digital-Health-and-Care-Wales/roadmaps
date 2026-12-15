import { QueryClient } from "@tanstack/svelte-query"
import { render } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import {
  useDisconnectQuestion,
  useRequestDisconnect,
} from "@/features/auth/disconnect-request.svelte.ts"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import ContractsTestHost from "../testing/contracts-test-host.svelte"
import { createAppHeldState } from "./held-state"
import { editRoadmap } from "./pending-changes"
import {
  useChangedRoadmapCount,
  useChangedRoadmapCountInTab,
  usePendingChanges,
  useRoadmapChanges,
} from "./pending-changes-context.svelte.ts"

const roadmap = createTestRoadmap("producta", "Product A")

/** Dispatches the browser's `beforeunload`: whether something asked to stay. */
function leave(): boolean {
  const event = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe("PendingChangesProvider: leaving the tab, reconciliation & tenant scopes (S8, STY-112 D12, STY-129 S3)", () => {
  it("asks nothing once the changes are discarded just before the tab leaves, before Svelte flushes", () => {
    const queryClient = new QueryClient()
    const authClient = createFakeAuthClient(apiConnected(), { mode: "api" })
    const heldState = createAppHeldState(queryClient)
    render(ContractsTestHost, {
      queryClient,
      authClient,
      heldState,
      scope: "dhcw",
    })

    heldState.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
      )
    flushSync()
    expect(leave()).toBe(true)

    // As accepting an invitation does: discard, then leave at once (D12).
    heldState.discard("sign-out")

    expect(leave()).toBe(false)
  })

  it("reconciles pending changes on fresh reads per tenant and follows tenant scope switches", async () => {
    const queryClient = new QueryClient()
    const authClient = createFakeAuthClient(apiConnected(), { mode: "api" })
    const heldState = createAppHeldState(queryClient)
    let pending: ReturnType<typeof usePendingChanges> | undefined
    let productAChanges: ReturnType<typeof useRoadmapChanges> | undefined
    let scopeCount: ReturnType<typeof useChangedRoadmapCount> | undefined
    let tabCount: ReturnType<typeof useChangedRoadmapCountInTab> | undefined
    let requestDisconnect: (() => void) | undefined
    let question: ReturnType<typeof useDisconnectQuestion> | undefined

    const run = () => {
      pending = usePendingChanges()
      productAChanges = useRoadmapChanges("producta")
      scopeCount = useChangedRoadmapCount()
      tabCount = useChangedRoadmapCountInTab()
      requestDisconnect = useRequestDisconnect()
      question = useDisconnectQuestion()
    }
    const rendered = render(ContractsTestHost, {
      queryClient,
      authClient,
      heldState,
      scope: "dhcw",
      run,
    })

    heldState.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
      )
    flushSync()

    expect(scopeCount?.current).toBe(1)
    expect(tabCount?.current).toBe(1)
    expect(productAChanges?.current?.roadmap.title?.value).toBe("Product A2")
    expect(pending?.current.changes.size).toBe(1)

    // Disconnecting with pending changes opens the question instead of signing out immediately.
    requestDisconnect?.()
    flushSync()
    expect(question?.open).toBe(true)
    expect(authClient.disconnect).not.toHaveBeenCalled()
    question?.onCancel()
    flushSync()
    expect(question?.open).toBe(false)

    // Switching scope shows the other tenant's empty store while tabCount still counts DHCW.
    await rendered.rerender({
      queryClient,
      authClient,
      heldState,
      scope: "cwm-aur",
      run,
    })
    expect(scopeCount?.current).toBe(0)
    expect(productAChanges?.current).toBeUndefined()
    expect(tabCount?.current).toBe(1)

    // A read under cwm-aur never reconciles DHCW's pending edit.
    queryClient.setQueryData(roadmapKeysFor("cwm-aur").list(), [
      { ...roadmap, title: { en: "Product A2", cy: "" } },
    ])
    flushSync()
    expect(tabCount?.current).toBe(1)

    // A read under DHCW carrying the published title drops the now-matching pending edit.
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
      { ...roadmap, title: { en: "Product A2", cy: "" } },
    ])
    flushSync()
    expect(tabCount?.current).toBe(0)
  })
})
