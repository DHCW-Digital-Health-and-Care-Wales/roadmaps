import { waitFor } from "@testing-library/dom"
import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { gotoCalls, setMockPage } from "@/test/kit-mocks.svelte.ts"

import { renderRoadmapsHook } from "../testing/render-roadmaps-hook"
import { useAddedRoadmapNotice } from "./use-added-roadmap.svelte.ts"

describe("useAddedRoadmapNotice URL resolution", () => {
  it("clears roadmapAdded state without passing runtime pathnames containing brackets to resolve()", async () => {
    setMockPage({
      url: "#/roadmaps/sheet[v2]?lang=cy",
      params: { roadmapId: "sheet[v2]" },
      route: { id: "/roadmaps/[roadmapId]" },
      state: { roadmapAdded: true },
    })

    const roadmap = createTestRoadmap("sheet[v2]", "Sheet [v2]", {
      published: false,
    })
    const { result } = renderRoadmapsHook(() =>
      useAddedRoadmapNotice(() => roadmap),
    )

    expect(result.current.shown).toBe(true)
    await waitFor(() => {
      expect(gotoCalls).toContainEqual({
        url: "#/roadmaps/sheet[v2]?lang=cy",
        options: {
          shallow: true,
          replace: true,
          reset: false,
          state: {},
        },
      })
    })
  })
})
