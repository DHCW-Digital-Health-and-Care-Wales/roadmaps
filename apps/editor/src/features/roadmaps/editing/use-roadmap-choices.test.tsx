import { waitFor } from "@testing-library/react"
import { expect, it } from "vitest"

import type { Category } from "@/domain/roadmap/category"
import { connected } from "@/test/connected-state"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { useRoadmapChoices } from "./use-roadmap-choices"

const CATEGORIES: readonly Category[] = [
  { id: "care", name: { en: "Care", cy: "Chwarae" }, retiredAt: null },
  { id: "tests", name: { en: "Tests", cy: "Clefydau" }, retiredAt: null },
]

it("offers categories by the name shown, in the reader's language (STY-245 D10)", async () => {
  const { result } = renderHookWithProviders(() => useRoadmapChoices(true), {
    authState: connected,
    repository: createInMemoryRoadmapRepository(
      [],
      {},
      { categories: CATEGORIES },
    ),
    language: "cy",
  })

  await waitFor(() => {
    const field = result.current
      .fields(null)
      .fields.find(({ name }) => name === "categoryId")
    expect(field?.options?.map(({ label }) => label)).toEqual([
      "Dim categori",
      "Clefydau",
      "Chwarae",
    ])
  })
})
