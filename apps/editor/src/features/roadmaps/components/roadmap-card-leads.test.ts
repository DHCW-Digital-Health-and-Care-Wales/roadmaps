import { render, screen, within } from "@testing-library/svelte"
import { describe, expect, it } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import type { Language } from "@/i18n"
import { createTestServices } from "@/test/test-services"

import type { CardLeads } from "../hooks/use-roadmaps-with-leads.svelte.ts"
import ContractsTestHost from "../testing/contracts-test-host.svelte"
import RoadmapCard from "./roadmap-card.svelte"

// STY-170 S2, S4: an API-mode card names its assigned leads in place of its public
// product lead (D8), two at most in the API's order (D17), and loads them quietly (D18).

const ME = "p-me"
const CARYS = { personId: ME, displayName: "Carys Evans" }
const ALUN = { personId: "p-alun", displayName: "Alun Price" }
const GARETH = { personId: "p-gareth", displayName: "Gareth Davies" }
const NIA = { personId: "p-nia", displayName: "Nia Williams" }

const roadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  productLead: "Ffion Morgan",
  lastUpdated: "2026-10-01",
})

async function renderCard(leads?: CardLeads, language: Language = "en") {
  const services = createTestServices({ language })
  render(ContractsTestHost, {
    queryClient: services.queryClient,
    authClient: services.authClient,
    heldState: services.heldState,
    roadmapRepositoryFor: services.roadmapRepositoryFor,
    assignmentsRepositoryFor: services.assignmentsRepositoryFor,
    i18n: services.i18n,
    scope: "dhcw",
    component: RoadmapCard,
    componentProps: { roadmap, leads },
  })
  return screen.findByRole("link", { name: /NHS Wales App|Ap GIG Cymru/ })
}

function read(...leads: (typeof CARYS)[]): CardLeads {
  return { kind: "read", leads, personId: ME }
}

describe("A card's assigned leads (STY-170 S2)", () => {
  it("names them in place of the public product lead, as the link's description", async () => {
    const link = await renderCard(read(CARYS, GARETH))

    expect(
      screen.getByText("Assigned leads: Carys Evans (you) and Gareth Davies"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Public product lead/)).toBeNull()
    expect(link).toHaveAccessibleDescription(
      "Assigned leads: Carys Evans (you) and Gareth Davies Updated 1 October 2026",
    )
  })

  it("names two in the API's order, the reader where they fall, and counts the rest (D17)", async () => {
    await renderCard(read(ALUN, CARYS, GARETH, NIA))

    expect(
      screen.getByText(
        "Assigned leads: Alun Price, Carys Evans (you) and 2 others",
      ),
    ).toBeInTheDocument()
  })

  it("says when no one is assigned", async () => {
    await renderCard(read())

    expect(screen.getByText("Assigned leads: None")).toBeInTheDocument()
  })

  it("speaks Welsh", async () => {
    await renderCard(read(ALUN, CARYS), "cy")

    expect(
      screen.getByText("Arweinwyr penodedig: Alun Price a Carys Evans (chi)"),
    ).toBeInTheDocument()
  })

  it("shows a quiet skeleton while they load, claiming none and describing nothing (D18)", async () => {
    const link = await renderCard({ kind: "loading" })
    // The card's content beside its swatch: the link and what describes it.
    const card = link.parentElement
    if (!card) throw new Error("no card")

    expect(
      screen.queryByText(/Assigned leads|None|Public product lead/),
    ).toBeNull()
    expect(card.querySelector('[data-slot="skeleton"]')).not.toBeNull()
    expect(within(card).queryByRole("status")).toBeNull()
    expect(link).toHaveAccessibleDescription("Updated 1 October 2026")
  })

  it("names none, and no public product lead, once they can't be read (D18)", async () => {
    const link = await renderCard({ kind: "unread" })

    expect(screen.queryByText(/Assigned leads|Public product lead/)).toBeNull()
    expect(link).toHaveAccessibleDescription("Updated 1 October 2026")
  })

  it("keeps the public product lead where no leads are assigned (Sheets mode, D8)", async () => {
    await renderCard()

    expect(
      screen.getByText("Public product lead: Ffion Morgan"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Assigned leads/)).toBeNull()
  })
})
