import { screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { ApiRoadmapRepository } from "@/infrastructure/roadmaps-api"
import { renderWithProviders } from "@/test/render-with-providers"

function main() {
  return within(screen.getByRole("main"))
}

describe("API mode, before the API serves roadmaps (S4)", () => {
  it.each([
    ["the roadmap list", "/"],
    ["a roadmap", "/roadmaps/producta"],
    ["the families", "/families"],
  ])(
    "shows %s as not available yet, calmly and without retrying",
    async (_name, path) => {
      const repository = new ApiRoadmapRepository()
      const listRoadmaps = vi.spyOn(repository, "listRoadmaps")
      await renderWithProviders({
        path,
        authMode: "api",
        authState: apiConnected(),
        repository,
      })

      const title = await main().findByText("Not available yet")
      const status = title.closest("[role=status]")
      expect(status).toHaveTextContent(
        "This part of the editor isn't available yet.",
      )
      expect(main().queryByRole("alert")).not.toBeInTheDocument()
      // Not retryable, so asked once per query.
      expect(listRoadmaps.mock.calls.length).toBeLessThanOrEqual(1)
    },
  )
})
