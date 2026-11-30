import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { ApiRoadmapRepository } from "@/infrastructure/roadmaps-api"
import { renderWithProviders } from "@/test/render-with-providers"

function main() {
  return within(screen.getByRole("main"))
}

describe("API mode, before the API serves roadmaps (S4)", () => {
  it.each([
    ["the roadmap list", "/dhcw/"],
    ["a roadmap", "/dhcw/roadmaps/producta"],
    ["the families", "/dhcw/families"],
  ])("shows %s as not available yet, calmly", async (_name, path) => {
    await renderWithProviders({
      path,
      authMode: "api",
      authState: apiConnected(),
      repository: new ApiRoadmapRepository(),
    })

    const title = await main().findByText("Not available yet")
    const status = title.closest("[role=status]")
    expect(status).toHaveTextContent(
      "This part of the editor isn't available yet.",
    )
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })
})
