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
import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"
import { AppError } from "@/lib/errors"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { LET_GO } from "../testing/let-go"
import { renderRoadmapsHook } from "../testing/render-roadmaps-hook"
import { roadmapKeysFor } from "./roadmap-queries"
import { useAddingRoadmap, useAddRoadmap } from "./use-add-roadmap.svelte.ts"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const both = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

const INPUT = {
  title: "Dental records",
  shortName: "dental-records",
  familyId: null,
  categoryId: null,
  productLead: "",
}

const ADDED_ROADMAP = createTestRoadmap("dental-records", "Dental records")

/** Adds a roadmap in `dhcw`, held open until `answer()`; `moveTo` moves the tab. */
function renderHeldAdd(status: "added" | "unconfirmed") {
  const { held, release, released } = holdCall(() =>
    Promise.resolve(
      status === "added"
        ? {
            status,
            roadmap: ADDED_ROADMAP,
          }
        : { status },
    ),
  )
  const repository: RoadmapRepository = {
    ...createInMemoryRoadmapRepository(),
    addRoadmap: held,
  }
  const rendered = renderRoadmapsHook(useAddRoadmap, {
    authMode: "api",
    authState: apiConnected(both),
    repository,
    scope: "dhcw",
  })
  for (const tenantSlug of ["dhcw", "cwm-aur"]) {
    rendered.queryClient.setQueryData(assignmentKeysFor(tenantSlug), {
      assignments: [],
      assignableMembers: [],
    })
  }
  const add = async () => {
    flushSync(() => {
      rendered.result.current.mutate(INPUT)
    })
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
  }
  const moveTo = async (tenantSlug: string) => {
    await rendered.setScope(tenantSlug)
  }
  const answer = async () => {
    release()
    await released
    await tick()
  }
  const invalidated = (tenantSlug: string) =>
    rendered.queryClient.getQueryState(assignmentKeysFor(tenantSlug))
      ?.isInvalidated
  return { add, moveTo, answer, invalidated }
}

describe("useAddRoadmap's assignments (STY-168 D7)", () => {
  it("reads again the assignments of the tenant it added the roadmap in, though the tab moved", async () => {
    const { add, moveTo, answer, invalidated } = renderHeldAdd("added")
    await add()
    await moveTo("cwm-aur")

    await answer()

    await waitFor(() => {
      expect(invalidated("dhcw")).toBe(true)
    })
    expect(invalidated("cwm-aur")).toBe(false)
  })

  it("leaves them alone when no roadmap was added", async () => {
    const { add, answer, invalidated } = renderHeldAdd("unconfirmed")
    await add()

    await answer()

    expect(invalidated("dhcw")).toBe(false)
  })
})

describe("useAddRoadmap synchronous tenant write-scope binding & useAddingRoadmap", () => {
  it("binds repository, keys and scope synchronously before microtasks settle on an immediate tenant switch", async () => {
    const dhcwAdd = holdCall(() =>
      Promise.resolve({ status: "added" as const, roadmap: ADDED_ROADMAP }),
    )
    const cwmAurAdd = vi.fn<RoadmapRepository["addRoadmap"]>()
    const dhcwRepo: RoadmapRepository = {
      ...createInMemoryRoadmapRepository([ADDED_ROADMAP]),
      addRoadmap: dhcwAdd.held,
    }
    const cwmAurOriginal = createTestRoadmap("existing", "Cwm Aur original")
    const cwmAurRepo: RoadmapRepository = {
      ...createInMemoryRoadmapRepository([cwmAurOriginal]),
      addRoadmap: cwmAurAdd,
    }
    const rendered = renderRoadmapsHook(
      () => ({ add: useAddRoadmap(), adding: useAddingRoadmap() }),
      {
        authMode: "api",
        authState: apiConnected(both),
        repositoryFor: (tenantSlug) =>
          tenantSlug === "cwm-aur" ? cwmAurRepo : dhcwRepo,
        scope: "dhcw",
      },
    )
    rendered.queryClient.setQueryData<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
      [],
    )
    rendered.queryClient.setQueryData<readonly Roadmap[]>(
      roadmapKeysFor("cwm-aur").list(),
      [cwmAurOriginal],
    )
    for (const tenantSlug of ["dhcw", "cwm-aur"]) {
      rendered.queryClient.setQueryData(assignmentKeysFor(tenantSlug), {
        assignments: [],
        assignableMembers: [],
      })
    }

    const onSuccess = vi.fn()
    // Switch scope synchronously in the same turn, before TanStack's mutation microtasks run.
    flushSync(() => {
      rendered.result.current.add.mutate(INPUT, { onSuccess })
      void rendered.setScope("cwm-aur")
    })

    await waitFor(() => {
      expect(dhcwAdd.held).toHaveBeenCalledOnce()
    })
    expect(cwmAurAdd).not.toHaveBeenCalled()
    // Tenant-scoped useAddingRoadmap(): DHCW's add does not lock Cwm Aur's dialog.
    expect(rendered.result.current.adding.current).toBe(false)
    await rendered.setScope("dhcw")
    expect(rendered.result.current.adding.current).toBe(true)
    await rendered.setScope("cwm-aur")
    expect(rendered.result.current.adding.current).toBe(false)

    dhcwAdd.release()
    await dhcwAdd.released
    await tick()

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith({
        status: "added",
        roadmap: ADDED_ROADMAP,
      })
    })
    expect(
      rendered.queryClient.getQueryData<readonly Roadmap[]>(
        roadmapKeysFor("dhcw").list(),
      ),
    ).toEqual([ADDED_ROADMAP])
    expect(
      rendered.queryClient.getQueryData<readonly Roadmap[]>(
        roadmapKeysFor("cwm-aur").list(),
      ),
    ).toEqual([cwmAurOriginal])
    expect(
      rendered.queryClient.getQueryState(assignmentKeysFor("dhcw"))
        ?.isInvalidated,
    ).toBe(true)
    expect(
      rendered.queryClient.getQueryState(assignmentKeysFor("cwm-aur"))
        ?.isInvalidated,
    ).toBe(false)
    await rendered.setScope("dhcw")
    await waitFor(() => {
      expect(rendered.result.current.adding.current).toBe(false)
    })
  })

  describe.each(LET_GO)(
    "once %s immediately after mutate, before microtasks settle",
    (_letGo, discard) => {
      it("suppresses cache patching, assignments invalidation, write hold and caller onSuccess", async () => {
        const dhcwAdd = holdCall(() =>
          Promise.resolve({ status: "added" as const, roadmap: ADDED_ROADMAP }),
        )
        const dhcwRepo: RoadmapRepository = {
          ...createInMemoryRoadmapRepository(),
          addRoadmap: dhcwAdd.held,
        }
        const rendered = renderRoadmapsHook(useAddRoadmap, {
          authMode: "api",
          authState: apiConnected(both),
          repository: dhcwRepo,
          scope: "dhcw",
        })
        rendered.queryClient.setQueryData<readonly Roadmap[]>(
          roadmapKeysFor("dhcw").list(),
          [],
        )
        rendered.queryClient.setQueryData(assignmentKeysFor("dhcw"), {
          assignments: [],
          assignableMembers: [],
        })
        const onSuccess = vi.fn()
        const onSettled = vi.fn()

        flushSync(() => {
          rendered.result.current.mutate(INPUT, { onSuccess, onSettled })
          discard(rendered.heldState)
        })

        await waitFor(() => {
          expect(dhcwAdd.held).toHaveBeenCalledOnce()
        })
        dhcwAdd.release()
        await dhcwAdd.released
        await tick()
        await waitFor(() => {
          expect(rendered.queryClient.isMutating()).toBe(0)
        })

        expect(onSuccess).not.toHaveBeenCalled()
        expect(onSettled).not.toHaveBeenCalled()
        expect(
          rendered.queryClient.getQueryData<readonly Roadmap[]>(
            roadmapKeysFor("dhcw").list(),
          ) ?? [],
        ).toEqual([])
        expect(
          rendered.queryClient.getQueryState(assignmentKeysFor("dhcw"))
            ?.isInvalidated ?? false,
        ).toBe(false)
        expect(rendered.heldState.writeHold.getSnapshot()).toBeNull()
      })

      it("suppresses caller onError on rejection", async () => {
        const dhcwAdd = holdCall(() => Promise.reject(new AppError("network")))
        const dhcwRepo: RoadmapRepository = {
          ...createInMemoryRoadmapRepository(),
          addRoadmap: dhcwAdd.held,
        }
        const rendered = renderRoadmapsHook(useAddRoadmap, {
          authMode: "api",
          authState: apiConnected(both),
          repository: dhcwRepo,
          scope: "dhcw",
        })
        const onError = vi.fn()

        flushSync(() => {
          rendered.result.current.mutate(INPUT, { onError })
          discard(rendered.heldState)
        })

        await waitFor(() => {
          expect(dhcwAdd.held).toHaveBeenCalledOnce()
        })
        dhcwAdd.release()
        await dhcwAdd.released.catch(() => undefined)
        await tick()
        await waitFor(() => {
          expect(rendered.queryClient.isMutating()).toBe(0)
        })

        expect(onError).not.toHaveBeenCalled()
      })
    },
  )

  it("still delivers caller onError for a same-tenant error such as session expiry", async () => {
    const error = new AppError("unauthenticated")
    const dhcwRepo: RoadmapRepository = {
      ...createInMemoryRoadmapRepository(),
      addRoadmap: () => Promise.reject(error),
    }
    const rendered = renderRoadmapsHook(useAddRoadmap, {
      authMode: "api",
      authState: apiConnected(both),
      repository: dhcwRepo,
      scope: "dhcw",
    })
    const onError = vi.fn()

    flushSync(() => {
      rendered.result.current.mutate(INPUT, { onError })
    })

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(error)
    })
  })
})
