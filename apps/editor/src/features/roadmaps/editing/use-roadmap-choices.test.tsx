import { waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import type { Category } from "@/domain/roadmap/category"
import { connected } from "@/test/connected-state"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { useRoadmapChoices } from "./use-roadmap-choices"

// In no order of either language's.
const CATEGORIES: readonly Category[] = [
  { id: "tests", name: { en: "Tests", cy: "Clefydau" } },
  { id: "care", name: { en: "Care", cy: "Chwarae" } },
  { id: "eyes", name: { en: "Eyes", cy: "" } },
]

describe("useRoadmapChoices' categories (STY-245 D10)", () => {
  it.each([
    ["sheets", "en", ["No category", "Care", "Eyes", "Tests"]],
    ["sheets", "cy", ["Dim categori", "Clefydau", "Chwarae", "Eyes"]],
    ["api", "en", ["No category", "Care", "Eyes", "Tests"]],
    ["api", "cy", ["Dim categori", "Clefydau", "Chwarae", "Eyes"]],
  ] as const)(
    "are offered by the name shown, in %s mode in %s",
    async (authMode, language, labels) => {
      const { result } = renderHookWithProviders(
        () => useRoadmapChoices(true),
        {
          authMode,
          authState: authMode === "api" ? apiConnected() : connected,
          scope: () => (authMode === "api" ? "dhcw" : null),
          repository: createInMemoryRoadmapRepository(
            [],
            {},
            { categories: CATEGORIES },
          ),
          language,
        },
      )

      await waitFor(() => {
        const field = result.current
          .fields(null)
          .fields.find(({ name }) => name === "categoryId")
        expect(field?.options?.map(({ label }) => label)).toEqual(labels)
      })
    },
  )
})
