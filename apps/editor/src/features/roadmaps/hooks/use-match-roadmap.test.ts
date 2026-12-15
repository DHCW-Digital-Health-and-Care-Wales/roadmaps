import { waitFor } from "@testing-library/dom"
import { flushSync, tick } from "svelte"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { LET_GO } from "../testing/let-go"
import { renderRoadmapsHook } from "../testing/render-roadmaps-hook"
import { roadmapKeysFor } from "./roadmap-queries"
import { useMatchRoadmap } from "./use-match-roadmap.svelte.ts"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const both = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

const DHCW_BEFORE = createTestRoadmap("dental", "DHCW Dental")
const DHCW_CHANGED = createTestRoadmap("dental", "DHCW Dental, updated")
const CWM_AUR_ORIGINAL = createTestRoadmap("dental", "Cwm Aur Dental")

describe("useMatchRoadmap synchronous tenant write-scope binding", () => {
  it("sends to the starting repository and patches only its cache after an immediate tenant switch", async () => {
    const dhcwMatch = holdCall(() =>
      Promise.resolve({ status: "changed" as const, roadmap: DHCW_CHANGED }),
    )
    const cwmAurMatch = vi.fn<RoadmapRepository["matchRoadmapToLists"]>()
    const dhcwRepo: RoadmapRepository = {
      ...createInMemoryRoadmapRepository([DHCW_BEFORE]),
      matchRoadmapToLists: dhcwMatch.held,
    }
    const cwmAurRepo: RoadmapRepository = {
      ...createInMemoryRoadmapRepository([CWM_AUR_ORIGINAL]),
      matchRoadmapToLists: cwmAurMatch,
    }
    const rendered = renderRoadmapsHook(useMatchRoadmap, {
      authMode: "api",
      authState: apiConnected(both),
      repositoryFor: (tenantSlug) =>
        tenantSlug === "cwm-aur" ? cwmAurRepo : dhcwRepo,
      scope: "dhcw",
    })
    const initialUpdatedAt = 123_456
    rendered.queryClient.setQueryData<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
      [DHCW_BEFORE],
      { updatedAt: initialUpdatedAt },
    )
    rendered.queryClient.setQueryData<readonly Roadmap[]>(
      roadmapKeysFor("cwm-aur").list(),
      [CWM_AUR_ORIGINAL],
    )

    flushSync(() => {
      rendered.result.current.mutate(DHCW_BEFORE)
      void rendered.setScope("cwm-aur")
    })

    await waitFor(() => {
      expect(dhcwMatch.held).toHaveBeenCalledOnce()
    })
    expect(cwmAurMatch).not.toHaveBeenCalled()

    dhcwMatch.release()
    await dhcwMatch.released
    await tick()
    await waitFor(() => {
      expect(rendered.queryClient.isMutating()).toBe(0)
    })

    const dhcwState = rendered.queryClient.getQueryState<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
    )
    expect(dhcwState?.data).toEqual([DHCW_CHANGED])
    expect(dhcwState?.dataUpdatedAt).toBe(initialUpdatedAt)
    expect(
      rendered.queryClient.getQueryData<readonly Roadmap[]>(
        roadmapKeysFor("cwm-aur").list(),
      ),
    ).toEqual([CWM_AUR_ORIGINAL])
  })

  it("holds a lost answer under the starting tenant after an immediate tenant switch", async () => {
    const dhcwMatch = holdCall(() =>
      Promise.resolve({ status: "unconfirmed" as const }),
    )
    const cwmAurMatch = vi.fn<RoadmapRepository["matchRoadmapToLists"]>()
    const rendered = renderRoadmapsHook(useMatchRoadmap, {
      authMode: "api",
      authState: apiConnected(both),
      repositoryFor: (tenantSlug) =>
        tenantSlug === "cwm-aur"
          ? {
              ...createInMemoryRoadmapRepository([CWM_AUR_ORIGINAL]),
              matchRoadmapToLists: cwmAurMatch,
            }
          : {
              ...createInMemoryRoadmapRepository([DHCW_BEFORE]),
              matchRoadmapToLists: dhcwMatch.held,
            },
      scope: "dhcw",
    })

    flushSync(() => {
      rendered.result.current.mutate(DHCW_BEFORE)
      void rendered.setScope("cwm-aur")
    })

    await waitFor(() => {
      expect(dhcwMatch.held).toHaveBeenCalledOnce()
    })
    expect(cwmAurMatch).not.toHaveBeenCalled()

    dhcwMatch.release()
    await dhcwMatch.released
    await tick()
    await waitFor(() => {
      expect(rendered.queryClient.isMutating()).toBe(0)
    })

    expect(rendered.heldState.writeHold.getSnapshot()?.request.tenantSlug).toBe(
      "dhcw",
    )
  })

  describe.each(LET_GO)(
    "once %s immediately after mutate, before microtasks settle",
    (_letGo, discard) => {
      it("suppresses cache patching, write hold and caller onSuccess", async () => {
        const dhcwMatch = holdCall(() =>
          Promise.resolve({
            status: "changed" as const,
            roadmap: DHCW_CHANGED,
          }),
        )
        const rendered = renderRoadmapsHook(useMatchRoadmap, {
          authMode: "api",
          authState: apiConnected(both),
          repository: {
            ...createInMemoryRoadmapRepository([DHCW_BEFORE]),
            matchRoadmapToLists: dhcwMatch.held,
          },
          scope: "dhcw",
        })
        rendered.queryClient.setQueryData<readonly Roadmap[]>(
          roadmapKeysFor("dhcw").list(),
          [DHCW_BEFORE],
        )
        const onSuccess = vi.fn()

        flushSync(() => {
          rendered.result.current.mutate(DHCW_BEFORE, { onSuccess })
          discard(rendered.heldState)
        })

        await waitFor(() => {
          expect(dhcwMatch.held).toHaveBeenCalledOnce()
        })
        dhcwMatch.release()
        await dhcwMatch.released
        await tick()
        await waitFor(() => {
          expect(rendered.queryClient.isMutating()).toBe(0)
        })

        expect(onSuccess).not.toHaveBeenCalled()
        expect(
          rendered.queryClient.getQueryData<readonly Roadmap[]>(
            roadmapKeysFor("dhcw").list(),
          ),
        ).not.toEqual([DHCW_CHANGED])
        expect(rendered.heldState.writeHold.getSnapshot()).toBeNull()
      })

      it("suppresses caller onError on rejection while still running onSettled cleanup", async () => {
        const dhcwMatch = holdCall(() =>
          Promise.reject(new AppError("network")),
        )
        const rendered = renderRoadmapsHook(useMatchRoadmap, {
          authMode: "api",
          authState: apiConnected(both),
          repository: {
            ...createInMemoryRoadmapRepository([DHCW_BEFORE]),
            matchRoadmapToLists: dhcwMatch.held,
          },
          scope: "dhcw",
        })
        const onError = vi.fn()
        const onSettled = vi.fn()

        flushSync(() => {
          rendered.result.current.mutate(DHCW_BEFORE, { onError, onSettled })
          discard(rendered.heldState)
        })

        await waitFor(() => {
          expect(dhcwMatch.held).toHaveBeenCalledOnce()
        })
        dhcwMatch.release()
        await dhcwMatch.released.catch(() => undefined)
        await tick()
        await waitFor(() => {
          expect(rendered.queryClient.isMutating()).toBe(0)
        })

        expect(onError).not.toHaveBeenCalled()
        expect(onSettled).toHaveBeenCalledOnce()
      })
    },
  )

  it("still delivers caller onError and onSettled for a same-tenant error such as session expiry", async () => {
    const error = new AppError("unauthenticated")
    const rendered = renderRoadmapsHook(useMatchRoadmap, {
      authMode: "api",
      authState: apiConnected(both),
      repository: {
        ...createInMemoryRoadmapRepository([DHCW_BEFORE]),
        matchRoadmapToLists: () => Promise.reject(error),
      },
      scope: "dhcw",
    })
    const onError = vi.fn()
    const onSettled = vi.fn()

    flushSync(() => {
      rendered.result.current.mutate(DHCW_BEFORE, { onError, onSettled })
    })

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(error)
    })
    expect(onSettled).toHaveBeenCalledOnce()
  })
})
