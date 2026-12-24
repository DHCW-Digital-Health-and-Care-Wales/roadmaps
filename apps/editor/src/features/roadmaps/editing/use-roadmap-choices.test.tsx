import { waitFor } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import type { Category } from "@/domain/roadmap/category"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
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

it("names a family or category a spreadsheet names without an ID, and has no list of", async () => {
  const roadmap = createTestRoadmap("producta", "Product A", {
    family: { en: "Single Record", cy: "Cofnod Sengl" },
    category: { en: "Care", cy: "Gofal" },
  })
  const { result } = renderHookWithProviders(() => useRoadmapChoices(true), {
    authState: connected,
    repository: createInMemoryRoadmapRepository(
      [],
      {},
      { families: null, categories: null },
    ),
  })

  await waitFor(() => {
    const { fields } = result.current.fields({ read: roadmap, shown: roadmap })
    expect(
      fields.map(({ fixed }) => renderToStaticMarkup(fixed?.text)),
    ).toEqual(["<p>Single Record</p>", "<p>Care</p>"])
  })
})
