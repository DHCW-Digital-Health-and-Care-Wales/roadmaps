import { screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import type { Language } from "@/i18n"
import { renderWithI18n } from "@/test/render-with-i18n"

import { tenantLinks } from "../navigation/workspace-links.svelte.ts"
import RoadmapLinkListHost from "../testing/roadmap-link-list-host.svelte"

const TOGGLE_NAMES = {
  showAll: "Show all 5 roadmaps for Carys Evans",
  showFewer: "Show fewer roadmaps for Carys Evans",
}

function roadmapsTitled(count: number) {
  return Array.from({ length: count }, (_, index) =>
    createTestRoadmap(
      `product${String(index + 1)}`,
      `Product ${String(index + 1)}`,
    ),
  )
}

function renderList(count: number, language: Language = "en") {
  renderWithI18n(RoadmapLinkListHost, {
    props: {
      roadmaps: roadmapsTitled(count),
      linkTo: tenantLinks("dhcw").roadmap,
      toggleNames: TOGGLE_NAMES,
    },
    language,
  })
  return { user: userEvent.setup() }
}

describe("a list of roadmap links (STY-170 D14)", () => {
  it("links every roadmap to its tenant's page, in the order given, with no toggle for three", () => {
    renderList(3)

    const links = screen.getAllByRole("link")
    expect(links.map((link) => link.textContent.trim())).toEqual([
      "Product 1",
      "Product 2",
      "Product 3",
    ])
    expect(links[0]).toHaveAttribute("href", "#/dhcw/roadmaps/product1")
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("shows the first three until Show all, named as given, then all until Show fewer", async () => {
    const { user } = renderList(5)

    expect(screen.getAllByRole("link")).toHaveLength(3)
    const showAll = screen.getByRole("button", { name: TOGGLE_NAMES.showAll })
    expect(showAll).toHaveTextContent(/^Show all 5$/)

    await user.click(showAll)

    expect(screen.getAllByRole("link")).toHaveLength(5)
    const showFewer = screen.getByRole("button", {
      name: TOGGLE_NAMES.showFewer,
    })
    expect(showFewer).toHaveTextContent(/^Show fewer$/)

    await user.click(showFewer)

    expect(screen.getAllByRole("link")).toHaveLength(3)
  })

  it("words the toggle in Welsh", async () => {
    const { user } = renderList(5, "cy")

    const showAll = screen.getByRole("button", { name: TOGGLE_NAMES.showAll })
    expect(showAll).toHaveTextContent(/^Dangos pob un o'r 5$/)
    await user.click(showAll)
    expect(
      screen.getByRole("button", { name: TOGGLE_NAMES.showFewer }),
    ).toHaveTextContent(/^Dangos llai$/)
  })
})
