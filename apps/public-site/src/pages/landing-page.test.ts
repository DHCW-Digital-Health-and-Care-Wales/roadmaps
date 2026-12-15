// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import fixture from "../../e2e/fixtures/roadmaps.json"
import { ANNOUNCE_DELAY_MS } from "../components/search-bar"
import type { Language } from "../i18n"
import { findOrganisation } from "../lib/roadmaps"
import {
  NO_ORG_FILTER,
  type CategoryRef,
  type OrgFilter,
  type Roadmap,
} from "../lib/types"
import {
  renderWithLanguage,
  resetTestNavigation,
} from "../test/render-with-language"
import LandingPage from "./landing-page.svelte"

const [base, withoutCardiff] = fixture as Roadmap[]
if (!base || !withoutCardiff)
  throw new Error("The example data has too few roadmaps")
const loc = (en: string, cy = "") => ({ en, cy })

// Categories as the snapshot names them: DHCW's built-in ones by key.
const CATEGORIES: Record<string, CategoryRef> = {
  "public-health-apps": {
    key: "public-health-apps",
    name: loc("Public Health & Apps", "Iechyd y Cyhoedd ac Apiau"),
    position: 1,
  },
  "gp-community-services": {
    key: "gp-community-services",
    name: loc("GP & Community Services"),
    position: 2,
  },
  "hospital-specialist-care": {
    key: "hospital-specialist-care",
    name: loc("Hospital & Specialist Care"),
    position: 5,
  },
}

const roadmap = (
  slug: string,
  category: string | CategoryRef | null,
  title: string,
  family = "",
  welshTitle = "",
): Roadmap => ({
  ...base,
  slug,
  meta: {
    ...base.meta,
    title: loc(title, welshTitle),
    category:
      typeof category === "string" ? (CATEGORIES[category] ?? null) : category,
    family: loc(family),
    serviceDescription: loc(`About ${title}`),
  },
})

const welshSummary = (r: Roadmap): Roadmap => ({
  ...r,
  meta: {
    ...r.meta,
    serviceDescription: { ...r.meta.serviceDescription, cy: "Am y trywydd" },
  },
})

const vaccines = roadmap("vaccines", "public-health-apps", "Vaccines")
const categorised = [
  vaccines,
  roadmap("patients", "hospital-specialist-care", "Patients", "Single Record"),
  roadmap("core", "hospital-specialist-care", "Core Experience"),
  roadmap("pharmacy", "gp-community-services", "Choose Pharmacy"),
]
const uncategorised = roadmap("misc", null, "Miscellany")

const renderLanding = (
  roadmaps: Roadmap[],
  lang: Language = "en",
  filter = NO_ORG_FILTER,
) =>
  renderWithLanguage(LandingPage, {
    lang,
    props: { roadmaps, filter },
  })

const tiles = () => {
  const nav = screen.queryByRole("navigation", { name: "Browse by category" })
  return nav
    ? within(nav)
        .queryAllByRole("link")
        .map((link) => link.getAttribute("href"))
    : []
}

const sectionHeadings = () =>
  screen
    .queryAllByRole("heading", { level: 2 })
    .filter((h) => h.closest("section")?.id.startsWith("category-"))
    .map((h) => h.textContent)

const cardTitles = (section: string) =>
  within(screen.getByRole("region", { name: section }))
    .getAllByRole("heading", { level: 3 })
    .map((h) => h.textContent)

const search = (value: string) =>
  fireEvent.input(screen.getByRole("searchbox"), {
    target: { value },
  })

// Lets the result count be announced, as after a pause in typing.
const pause = () => {
  flushSync(() => {
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  resetTestNavigation()
})

describe("LandingPage", () => {
  // roadmap-helpers.test.ts holds the grouping, sorting and counting rules.
  it("shows a section per category, Other last, each named one linked from a counted tile", () => {
    renderLanding([uncategorised, ...categorised])
    expect(sectionHeadings()).toEqual([
      "Public Health & Apps",
      "GP & Community Services",
      "Hospital & Specialist Care",
      "Other roadmaps",
    ])
    expect(cardTitles("Hospital & Specialist Care")).toEqual([
      "Core Experience",
      "Patients",
    ])
    expect(cardTitles("Other roadmaps")).toEqual(["Miscellany"])
    expect(
      screen.getByRole("region", { name: "Hospital & Specialist Care" }).id,
    ).toBe("category-hospital-specialist-care")
    expect(tiles()).toEqual([
      "#category-public-health-apps",
      "#category-gp-community-services",
      "#category-hospital-specialist-care",
    ])
    expect(
      screen.getByRole("link", { name: /Hospital & Specialist Care/ })
        .textContent,
    ).toContain("2 roadmaps")
    expect(
      screen.getByRole("link", { name: /Public Health & Apps/ }).textContent,
    ).toContain("1 roadmap")
  })

  it("names a category not built in from the snapshot, with no description", () => {
    renderLanding([
      vaccines,
      roadmap(
        "dental",
        { key: "dentistry", name: loc("Dentistry"), position: 3 },
        "Dental",
      ),
    ])
    expect(sectionHeadings()).toEqual(["Public Health & Apps", "Dentistry"])
    const section = screen.getByRole("region", { name: "Dentistry" })
    expect(section.id).toBe("category-dentistry")
    expect(section.querySelector("h2")?.nextElementSibling).toBeNull()
    expect(
      screen.getByRole("link", { name: /Dentistry/ }).textContent.trim(),
    ).toBe("Dentistry1 roadmap")
  })

  it("never has an Other tile, even when nothing has a category", () => {
    renderLanding([uncategorised])
    expect(sectionHeadings()).toEqual(["Other roadmaps"])
    expect(
      screen.queryByRole("navigation", { name: "Browse by category" }),
    ).toBeNull()
  })

  it("shows the family above the title", () => {
    renderLanding(categorised)
    const heading = screen.getByRole("heading", { level: 3, name: "Patients" })
    expect(heading.previousElementSibling?.textContent).toBe("Single Record")
    const core = screen.getByRole("heading", {
      level: 3,
      name: "Core Experience",
    })
    const coreCard = core.closest("li")
    expect(coreCard?.textContent).toContain("About Core Experience")
    expect(coreCard?.textContent).not.toContain("Single Record")
  })

  it("filters cards and sections, keeping every tile and announcing the count", async () => {
    renderLanding([uncategorised, ...categorised])
    const status = screen.getByRole("status")
    expect(status.textContent).toBe("5 roadmaps")
    const nav = screen.getByRole("navigation", { name: "Browse by category" })
    const tile = (name: string) => {
      const found = within(nav)
        .getAllByRole("listitem")
        .find((item) => item.textContent.includes(name))
      if (!found) throw new Error(`No ${name} tile`)
      return found
    }
    const names = [
      "Public Health & Apps",
      "GP & Community Services",
      "Hospital & Specialist Care",
    ]
    expect(within(nav).getAllByRole("listitem")).toHaveLength(3)

    await search("  record ")
    expect(sectionHeadings()).toEqual(["Hospital & Specialist Care"])
    expect(cardTitles("Hospital & Specialist Care")).toEqual(["Patients"])
    expect(within(nav).getAllByRole("listitem")).toHaveLength(3)
    expect(tile("Hospital & Specialist Care").textContent).toContain(
      "1 roadmap",
    )
    expect(
      within(tile("Hospital & Specialist Care"))
        .getByRole("link")
        .getAttribute("href"),
    ).toBe("#category-hospital-specialist-care")
    // A category with no matches has no section, so its tile is plain text.
    for (const name of ["Public Health & Apps", "GP & Community Services"]) {
      expect(tile(name).textContent).toContain("0 roadmaps")
      expect(within(tile(name)).queryByRole("link")).toBeNull()
    }

    pause()
    expect(status.textContent).toBe("Showing 1 of 5 roadmaps")

    await search("about MISC")
    expect(sectionHeadings()).toEqual(["Other roadmaps"])
    expect(within(nav).getAllByRole("listitem")).toHaveLength(3)
    expect(tiles()).toEqual([])

    await search("")
    expect(sectionHeadings()).toHaveLength(4)
    for (const name of names) {
      expect(within(tile(name)).getByRole("link")).toBeTruthy()
    }
    pause()
    expect(status.textContent).toBe("5 roadmaps")
  })

  it("describes the search with hint text", () => {
    renderLanding(categorised)
    const box = screen.getByRole("searchbox", { name: "Find a product" })
    const hint = document.getElementById(
      box.getAttribute("aria-describedby") ?? "",
    )
    expect(hint?.textContent).toBe(
      "Search by name, product family or description",
    )
  })

  it("shows the generic intro on a card with no description", () => {
    const bare: Roadmap = {
      ...uncategorised,
      meta: { ...uncategorised.meta, serviceDescription: loc("") },
    }
    renderLanding([bare, ...categorised])
    expect(
      screen.getByRole("link", { name: "Miscellany" }).closest("li")
        ?.textContent,
    ).toContain("direction")
  })

  it("says when nothing matches", async () => {
    renderLanding(categorised)
    expect(screen.queryByText(/No roadmaps match/)).toBeNull()
    await search("dentistry")
    expect(screen.getByText(/No roadmaps match your search/)).toBeTruthy()
    expect(sectionHeadings()).toEqual([])
  })

  it("is in Welsh, sorting and searching the Welsh text", async () => {
    renderLanding(
      [
        uncategorised,
        welshSummary(
          roadmap(
            "vaccines",
            "public-health-apps",
            "Vaccines",
            "",
            "Brechlynnau",
          ),
        ),
        roadmap("apps", "public-health-apps", "Apps", "", "Ystafell apiau"),
        roadmap("screening", "public-health-apps", "Screening"),
      ],
      "cy",
    )
    expect(
      screen.getByRole("navigation", { name: "Pori yn ôl categori" }),
    ).toBeTruthy()
    expect(
      screen.getByRole("searchbox", { name: "Dod o hyd i gynnyrch" }),
    ).toBeTruthy()
    expect(
      screen.getByRole("heading", { level: 2, name: "Trywyddion eraill" }),
    ).toBeTruthy()
    expect(screen.getByRole("status").textContent).toBe("4 trywydd")
    expect(cardTitles("Iechyd y Cyhoedd ac Apiau")).toEqual([
      "Brechlynnau",
      "Screening",
      "Ystafell apiau",
    ])
    await search("brechlyn")
    expect(cardTitles("Iechyd y Cyhoedd ac Apiau")).toEqual(["Brechlynnau"])
  })

  it("announces the count only once typing pauses", async () => {
    renderLanding(categorised)
    const status = screen.getByRole("status")
    await search("v")
    expect(sectionHeadings()).toEqual(["Public Health & Apps"])
    expect(status.textContent).toBe("4 roadmaps")
    flushSync(() => {
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS - 100)
    })
    await search("va")
    flushSync(() => {
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS - 100)
    })
    expect(status.textContent).toBe("4 roadmaps")
    flushSync(() => {
      vi.advanceTimersByTime(100)
    })
    expect(status.textContent).toBe("Showing 1 of 4 roadmaps")
  })

  it("says when there are no roadmaps", () => {
    renderLanding([])
    expect(
      screen.getByText("No roadmaps have been published yet."),
    ).toBeTruthy()
    expect(screen.queryByRole("search")).toBeNull()
  })

  describe("filtered by organisation", () => {
    // The fixture's first roadmap has 2 of its 9 items for Cardiff and Vale
    // alone; its second has none.
    const cardiffOnly: OrgFilter = {
      org: findOrganisation("cavuhb") ?? null,
      includeNational: false,
    }
    const roadmaps = [
      ...categorised,
      {
        ...roadmap("dental", "public-health-apps", "Dental"),
        items: withoutCardiff.items,
      },
    ]

    it("hides roadmaps without matching items, recounting the tiles", () => {
      renderLanding(roadmaps, "en", cardiffOnly)
      expect(screen.queryByRole("link", { name: "Dental" })).toBeNull()
      expect(
        screen.getByRole("link", { name: /Public Health & Apps/ }).textContent,
      ).toContain("1 roadmap")
      expect(screen.getByRole("status").textContent).toBe(
        "Showing 4 of 5 roadmaps for Cardiff and Vale",
      )
    })

    it("counts only the matching items on each card", () => {
      renderLanding([vaccines], "en", cardiffOnly)
      const card = screen
        .getByRole("link", { name: vaccines.meta.title.en })
        .closest("li")
      if (!card) throw new Error("The card has no list item")
      expect(card.textContent).toContain("2 of 9 items for Cardiff and Vale")
      const now = within(card).getByText("Now").closest("li")
      expect(now?.textContent).toContain("1Now")
    })

    it("offers to show every organisation when nothing matches", async () => {
      renderLanding([withoutCardiff], "en", cardiffOnly)
      expect(
        screen.getByText("No roadmaps have work for Cardiff and Vale yet."),
      ).toBeTruthy()
      expect(
        screen.getByRole("button", { name: "Show all organisations" }),
      ).toBeTruthy()

      cleanup()
      renderLanding(roadmaps, "en", cardiffOnly)
      await search("dentistry")
      expect(
        screen.getByText(
          "No roadmaps match your search for Cardiff and Vale. Try a different word.",
        ),
      ).toBeTruthy()
    })

    it("marks an English short name in each of its sentences on a Welsh page", () => {
      const cardiff = findOrganisation("cavuhb")
      if (!cardiff) throw new Error("The example data has no Cardiff and Vale")
      // As the public read API gives it: no Welsh short name (STY-158 D5).
      const englishOnly: OrgFilter = {
        org: { ...cardiff, shortName: loc("Cardiff and Vale") },
        includeNational: false,
      }
      const marked = (container: Element | null) => {
        if (!container) throw new Error("No sentence to look in")
        return within(container as HTMLElement)
          .getByText("Cardiff and Vale")
          .getAttribute("lang")
      }

      renderLanding([vaccines], "cy", englishOnly)
      expect(marked(screen.getByRole("status"))).toBe("en")
      expect(marked(document.querySelector("summary"))).toBe("en")
      expect(
        marked(
          screen
            .getByRole("link", { name: vaccines.meta.title.en })
            .closest("li"),
        ),
      ).toBe("en")

      cleanup()
      renderLanding([withoutCardiff], "cy", englishOnly)
      expect(marked(screen.getByText(/Does dim trywyddion/).closest("p"))).toBe(
        "en",
      )
    })
  })
})
