import { act, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { useAddRoadmap } from "./use-add-roadmap"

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

/** Adds a roadmap in `dhcw`, held open until `answer()`; `moveTo` moves the tab. */
function renderHeldAdd(status: "added" | "unconfirmed") {
  const { held, release, released } = holdCall(() =>
    Promise.resolve(
      status === "added"
        ? {
            status,
            roadmap: createTestRoadmap("dental-records", "Dental records"),
          }
        : { status },
    ),
  )
  const repository: RoadmapRepository = {
    ...createInMemoryRoadmapRepository(),
    addRoadmap: held,
  }
  const scope = { current: "dhcw" }
  const rendered = renderHookWithProviders(useAddRoadmap, {
    authMode: "api",
    authState: apiConnected(both),
    repository,
    scope: () => scope.current,
  })
  for (const tenantSlug of ["dhcw", "cwm-aur"]) {
    rendered.queryClient.setQueryData(assignmentKeysFor(tenantSlug), {
      assignments: [],
      assignableMembers: [],
    })
  }
  const add = async () => {
    act(() => {
      rendered.result.current.mutate(INPUT)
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
  const invalidated = (tenantSlug: string) =>
    rendered.queryClient.getQueryState(assignmentKeysFor(tenantSlug))
      ?.isInvalidated
  return { add, moveTo, answer, invalidated }
}

describe("useAddRoadmap's assignments (STY-168 D7)", () => {
  it("reads again the assignments of the tenant it added the roadmap in, though the tab moved", async () => {
    const { add, moveTo, answer, invalidated } = renderHeldAdd("added")
    await add()
    moveTo("cwm-aur")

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
