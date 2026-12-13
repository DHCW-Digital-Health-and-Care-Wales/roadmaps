import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { act, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import type { Language } from "@/i18n"
import { renderWithI18n } from "@/test/render-with-i18n"

import { tenantLinks } from "../navigation/workspace-links"
import { RoadmapLinkList } from "./roadmap-link-list"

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

/** The list in a router, holding its own `expanded` as its pages do. */
async function renderList(count: number, language: Language = "en") {
  const roadmaps = roadmapsTitled(count)
  function List() {
    const [expanded, setExpanded] = useState(false)
    return (
      <RoadmapLinkList
        roadmaps={roadmaps}
        linkTo={tenantLinks("dhcw").roadmap}
        expanded={expanded}
        onToggle={() => {
          setExpanded(!expanded)
        }}
        toggleNames={TOGGLE_NAMES}
      />
    )
  }
  const router = createRouter({
    routeTree: createRootRoute({ component: List }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  await act(() => router.load())
  renderWithI18n(<RouterProvider router={router} />, { language })
  return { user: userEvent.setup() }
}

describe("a list of roadmap links (STY-170 D14)", () => {
  it("links every roadmap to its tenant's page, in the order given, with no toggle for three", async () => {
    await renderList(3)

    const links = screen.getAllByRole("link")
    expect(links.map((link) => link.textContent)).toEqual([
      "Product 1",
      "Product 2",
      "Product 3",
    ])
    expect(links[0]).toHaveAttribute("href", "/dhcw/roadmaps/product1")
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("shows the first three until Show all, named as given, then all until Show fewer", async () => {
    const { user } = await renderList(5)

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
    const { user } = await renderList(5, "cy")

    const showAll = screen.getByRole("button", { name: TOGGLE_NAMES.showAll })
    expect(showAll).toHaveTextContent(/^Dangos pob un o'r 5$/)
    await user.click(showAll)
    expect(
      screen.getByRole("button", { name: TOGGLE_NAMES.showFewer }),
    ).toHaveTextContent(/^Dangos llai$/)
  })
})
