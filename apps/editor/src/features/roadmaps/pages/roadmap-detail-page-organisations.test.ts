import { screen, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { AppError } from "@/lib/errors"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import RoadmapDetailPage from "./roadmap-detail-page.svelte"

import { fieldTerm } from "../testing/field-term"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { card, refreshRoadmap } from "../testing/roadmap-page"

const roadmaps = [createTestRoadmap("producta", "Product A roadmap")]

/** The item's organisations as the card shows them. */
async function organisationsOf(title: string) {
  await screen.findByRole("heading", { level: 3, name: title })
  return fieldTerm(
    card(title),
    "Organisations",
  )?.nextElementSibling?.textContent.trim()
}

function render(repository: RoadmapRepository, language: "en" | "cy" = "en") {
  return renderWithProviders(RoadmapDetailPage, {
    url: "/roadmaps/producta",
    routeId: "/roadmaps/[roadmapId]",
    params: { roadmapId: "producta" },
    authState: connected,
    repository,
    language,
  })
}

const items = {
  producta: [
    createTestRoadmapItem("Cross-border work", {
      organisationIds: ["sbuhb", "national", "cavuhb"],
    }),
  ],
}

describe("RoadmapDetailPage organisations (STY-032)", () => {
  it("shows the item's listed organisations by short name, the national one first then alphabetical, and no id the list doesn't hold nor an unknown code (S1)", async () => {
    render(
      createInMemoryRoadmapRepository(roadmaps, {
        producta: [
          ...items.producta,
          createTestRoadmapItem("Typo", {
            organisationIds: ["cavuhb", "gone"],
            unknownOrganisationCodes: ["CAVHB"],
          }),
          createTestRoadmapItem("Only a typo", {
            unknownOrganisationCodes: ["CAVHB"],
          }),
        ],
      }),
    )

    expect(await organisationsOf("Cross-border work")).toBe(
      "All Wales, Cardiff and Vale, Swansea Bay",
    )
    expect(await organisationsOf("Typo")).toBe("Cardiff and Vale")
    expect(screen.queryByText("CAVHB")).not.toBeInTheDocument()
    expect(
      within(card("Only a typo")).queryByText("Organisations"),
    ).not.toBeInTheDocument()
  })

  describe("when the list can't be read (S5)", () => {
    it("shows the page's load failure with Retry, and no items, until the list is read", async () => {
      const user = userEvent.setup()
      const repository = createInMemoryRoadmapRepository(roadmaps, items)
      const listOrganisations = vi
        .fn<RoadmapRepository["listOrganisations"]>()
        .mockRejectedValueOnce(new AppError("network"))
        .mockRejectedValueOnce(new AppError("network"))
        .mockRejectedValueOnce(new AppError("network"))
        .mockResolvedValue([...TEST_ORGANISATIONS])
      render({ ...repository, listOrganisations })

      const alert = await screen.findByRole("alert")
      expect(
        within(alert).getByRole("heading", {
          level: 2,
          name: "Couldn't load this roadmap's items",
        }),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole("heading", { level: 3 }),
      ).not.toBeInTheDocument()

      await user.click(within(alert).getByRole("button", { name: "Retry" }))

      expect(await organisationsOf("Cross-border work")).toBe(
        "All Wales, Cardiff and Vale, Swansea Bay",
      )
    })

    it("fails with the list's error kind, not showing a stale name", async () => {
      const repository = createInMemoryRoadmapRepository(roadmaps, items, {
        organisations: new AppError("forbidden"),
      })
      render(repository)

      const alert = await screen.findByRole("alert")
      expect(alert).toHaveTextContent(/permission|access/i)
      expect(screen.queryByText("Cardiff and Vale")).not.toBeInTheDocument()
      expect(
        within(alert).queryByRole("button", { name: "Retry" }),
      ).not.toBeInTheDocument()
    })
  })

  it("reads the list again on Refresh", async () => {
    const user = userEvent.setup()
    const repository = createInMemoryRoadmapRepository(roadmaps, items)
    const listOrganisations = vi.spyOn(repository, "listOrganisations")
    render(repository)
    await organisationsOf("Cross-border work")
    expect(listOrganisations).toHaveBeenCalledTimes(1)

    await refreshRoadmap(user)

    await vi.waitFor(() => {
      expect(listOrganisations).toHaveBeenCalledTimes(2)
    })
  })
})
