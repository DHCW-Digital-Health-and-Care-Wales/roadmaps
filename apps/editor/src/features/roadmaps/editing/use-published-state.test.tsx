import { act, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { PublishedStateOutcome } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import type { HeldState } from "./held-state"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { useRoadmaps } from "../hooks/use-roadmaps"
import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { usePublishedState } from "./use-published-state"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const both = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

/** A roadmap not published, with the same id in both tenants. */
const roadmap = createTestRoadmap("producta", "Product A roadmap", {
  published: false,
})

/**
 * The roadmap's published state in the tab's scope, which a test moves by setting
 * `scope.current` and rerendering, with its publish held open until `release()`, then
 * answered with `outcome`.
 */
function renderHeldPublish(outcome: () => Promise<PublishedStateOutcome>) {
  const { held, release, released } = holdCall(outcome)
  const repository = createInMemoryRoadmapRepository([roadmap])
  vi.spyOn(repository, "setRoadmapPublished").mockImplementation(held)
  const scope = { current: "dhcw" }
  const rendered = renderHookWithProviders(
    () => usePublishedState(roadmap, []),
    {
      authMode: "api",
      authState: apiConnected(both),
      repository,
      scope: () => scope.current,
    },
  )
  /** Asks to publish and confirms, and waits for the write to be sent. */
  const publish = async () => {
    act(() => {
      rendered.result.current.ask()
    })
    act(() => {
      rendered.result.current.confirm()
    })
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
  }
  const moveTo = (tenantSlug: string) => {
    scope.current = tenantSlug
    rendered.rerender()
  }
  const answer = async () => {
    await act(async () => {
      release()
      await released
    })
  }
  return { ...rendered, repository, publish, moveTo, answer }
}

describe("usePublishedState's publish, bound to the tenant it was made in (STY-142 S2)", () => {
  it("is under way only in the tenant it was made in, not for the roadmap with the same id in another", async () => {
    const { result, publish, moveTo, answer } = renderHeldPublish(() =>
      Promise.resolve({ status: "set" }),
    )

    await publish()
    expect(result.current.pending).toBe(true)
    moveTo("cwm-aur")
    expect(result.current.pending).toBe(false)
    expect(result.current.available).toBe(true)
    moveTo("dhcw")
    expect(result.current.pending).toBe(true)

    await answer()
    await waitFor(() => {
      expect(result.current.pending).toBe(false)
    })
  })

  it("puts what it came to in the list of the tenant it was made in, and reads that tenant's again, though the tab has moved", async () => {
    const { queryClient, publish, moveTo, answer } = renderHeldPublish(() =>
      Promise.resolve({ status: "set" }),
    )
    const dhcwList = roadmapKeysFor("dhcw").list()
    const cwmAurList = roadmapKeysFor("cwm-aur").list()
    queryClient.setQueryData<readonly Roadmap[]>(dhcwList, [roadmap])
    queryClient.setQueryData<readonly Roadmap[]>(cwmAurList, [roadmap])

    await publish()
    moveTo("cwm-aur")
    await answer()

    await waitFor(() => {
      expect(queryClient.getQueryState(dhcwList)?.isInvalidated).toBe(true)
    })
    expect(
      queryClient.getQueryData<readonly Roadmap[]>(dhcwList)?.[0]?.published,
    ).toBe(true)
    expect(
      queryClient.getQueryData<readonly Roadmap[]>(cwmAurList)?.[0]?.published,
    ).toBe(false)
    expect(queryClient.getQueryState(cwmAurList)?.isInvalidated).toBe(false)
  })

  it("holds a lost answer for the tenant it was made in, though the tab has moved", async () => {
    const { heldState, publish, moveTo, answer } = renderHeldPublish(() =>
      Promise.resolve({ status: "unconfirmed" }),
    )

    await publish()
    moveTo("cwm-aur")
    await answer()

    await waitFor(() => {
      expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
        write: "published",
        landed: false,
        tenantSlug: "dhcw",
      })
    })
  })

  it.each([
    [
      "its tenant is let go of",
      (heldState: HeldState) => {
        heldState.writeHold.discardTenant("dhcw")
      },
    ],
    [
      "the session ends",
      (heldState: HeldState) => {
        heldState.writeHold.discardAll()
      },
    ],
  ])(
    "holds nothing for a lost answer once %s while it is under way",
    async (_name, letGo) => {
      const { result, heldState, publish, answer } = renderHeldPublish(() =>
        Promise.resolve({ status: "unconfirmed" }),
      )

      await publish()
      act(() => {
        letGo(heldState)
      })
      await answer()

      await waitFor(() => {
        expect(result.current.pending).toBe(false)
      })
      expect(heldState.writeHold.getSnapshot()).toBeNull()
    },
  )

  it("holds the app once it is set but the roadmap can't be read back, as landed (DEF-015)", async () => {
    const repository = createInMemoryRoadmapRepository([roadmap])
    vi.spyOn(repository, "setRoadmapPublished").mockResolvedValue({
      status: "set",
    })
    const { result, heldState } = renderHookWithProviders(
      () => ({
        roadmaps: useRoadmaps(),
        state: usePublishedState(roadmap, []),
      }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repository,
        scope: () => "dhcw",
      },
    )
    await waitFor(() => {
      expect(result.current.roadmaps.data).toBeDefined()
    })
    vi.spyOn(repository, "listRoadmaps").mockRejectedValue(
      new AppError("network"),
    )

    act(() => {
      result.current.state.ask()
    })
    act(() => {
      result.current.state.confirm()
    })

    await waitFor(() => {
      expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
        write: "published",
        landed: true,
        tenantSlug: "dhcw",
      })
    })
    // Its notice waits for the hold's Refresh.
    expect(result.current.state.notice).toBeNull()
  })
})
