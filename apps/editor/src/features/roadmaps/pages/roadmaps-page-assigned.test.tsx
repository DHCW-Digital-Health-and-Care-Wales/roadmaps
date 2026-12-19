import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import type { Language } from "@/i18n"
import { DESKTOP_WIDTH } from "@/lib/use-media-query"
import { connected } from "@/test/connected-state"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { readAgain } from "../testing/held-refresh"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { editItemText } from "../testing/item-dialog"

// STY-196: a Product Lead finds the roadmaps assigned to them on the roadmap list, by
// their tags among every roadmap and in a view of only those (STY-170 D4–D19).

const PUBLIC_SERVICES = { en: "Public Services", cy: "Gwasanaethau Cyhoeddus" }
const DATA = { en: "Data & Analytics", cy: "" }

/** Five roadmaps in two families and none; the reader may edit three of them. */
const roadmaps: Roadmap[] = [
  createTestRoadmap("nhs-wales-app", "NHS Wales App", {
    family: PUBLIC_SERVICES,
    category: { en: "Public Health", cy: "Iechyd y Cyhoedd" },
  }),
  createTestRoadmap("appointment-booking", "Appointment booking", {
    family: PUBLIC_SERVICES,
    canEdit: false,
    canPublish: false,
  }),
  createTestRoadmap("cancer-informatics", "Cancer informatics", {
    family: DATA,
    published: false,
  }),
  createTestRoadmap("pathology-results", "Pathology results", {
    family: DATA,
    canEdit: false,
    canPublish: false,
  }),
  createTestRoadmap("welsh-clinical-portal", "Welsh Clinical Portal"),
]

/** The test session's DHCW membership. */
function dhcwMembership(): TenantMembership {
  const [dhcw] = createTestApiSession().memberships
  if (!dhcw) throw new Error("No DHCW membership")
  return dhcw
}
const membership = dhcwMembership()

/** A session whose DHCW role holds `permissions`, for the person `personId`. */
function sessionWith(
  permissions: TenantMembership["permissions"],
  overrides: Partial<ApiSession> = {},
): ApiSession {
  return createTestApiSession({
    memberships: [{ ...membership, permissions }],
    ...overrides,
  })
}

const PRODUCT_LEAD = [
  "roadmaps:create",
  "roadmaps:edit",
  "roadmaps:publish",
  "tags:edit",
] as const satisfies TenantMembership["permissions"]
const productLead = sessionWith([...PRODUCT_LEAD])

function main() {
  return within(screen.getByRole("main"))
}

async function renderList({
  session = productLead,
  listed = roadmaps,
  language,
  items = {},
}: {
  session?: ApiSession
  listed?: readonly Roadmap[]
  language?: Language
  items?: Parameters<typeof createInMemoryRoadmapRepository>[1]
} = {}) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(listed, items)
  const rendered = await renderWithProviders({
    authMode: "api",
    authState: apiConnected(session),
    path: "/dhcw/",
    repository,
    ...(language ? { language } : {}),
  })
  return { user, repository, ...rendered }
}

/** The roadmap list's view switch. */
function viewSwitch() {
  return main().getByRole("group", { name: "Roadmaps view" })
}

function choice(name: RegExp | string) {
  return within(viewSwitch()).getByRole("button", { name })
}

/** The cards' titles in page order. */
function cardNames() {
  return main()
    .getAllByRole("list")
    .flatMap((list) => within(list).getAllByRole("link"))
    .map((link) => link.getAttribute("title"))
}

/** The shell's navigation beside the page, at a desktop's width. */
function navigation() {
  return within(screen.getByRole("navigation", { name: "Roadmaps" }))
}

function cardLink(title: string) {
  return main().getByRole("link", { name: title })
}

describe("The roadmap list to a Product Lead (STY-196 S1)", () => {
  it("opens on every roadmap, grouped, with Add and Refresh by the title and the switch under it", async () => {
    await renderList()

    expect(
      await main().findByRole("heading", { level: 1, name: "Roadmaps" }),
    ).toBeInTheDocument()
    await main().findAllByRole("list")
    expect(
      main().getByRole("button", { name: "Add a roadmap" }),
    ).toBeInTheDocument()
    expect(main().getByRole("button", { name: "Refresh" })).toBeInTheDocument()
    expect(choice("All roadmaps (5)")).toHaveAttribute("aria-pressed", "true")
    expect(choice("Assigned to you (3)")).toHaveAttribute(
      "aria-pressed",
      "false",
    )
    expect(
      main()
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["Data & Analytics", "Public Services", "No product family"])
  })

  it("tags only the roadmaps the reader may edit, leaving the others as they were", async () => {
    await renderList()
    await main().findAllByRole("list")

    expect(cardLink("Welsh Clinical Portal")).toHaveAccessibleDescription(
      "Assigned to you",
    )
    expect(cardLink("NHS Wales App")).toHaveAccessibleDescription(
      "Public Health Assigned to you",
    )
    // After the badge of what the public can see.
    expect(cardLink("Cancer informatics")).toHaveAccessibleDescription(
      "Not published Assigned to you",
    )
    for (const title of ["Appointment booking", "Pathology results"]) {
      expect(cardLink(title)).not.toHaveAttribute("aria-describedby")
    }
    expect(main().queryByText(/view only/i)).not.toBeInTheDocument()
  })

  it("shows only the reader's roadmaps in title order, under a count, naming each one's family and no tag", async () => {
    const { user } = await renderList()
    await main().findAllByRole("list")

    await user.click(choice(/^Assigned to you/))

    expect(choice("Assigned to you (3)")).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(choice("Assigned to you (3)")).toHaveFocus()
    expect(main().queryByRole("heading", { level: 2 })).not.toBeInTheDocument()
    expect(
      main().getByText("Showing 3 roadmaps assigned to you, 1 not published"),
    ).toBeInTheDocument()
    expect(
      main().getByRole("list", { name: "Assigned to you (3)" }),
    ).toBeInTheDocument()
    expect(cardNames()).toEqual([
      "Cancer informatics",
      "NHS Wales App",
      "Welsh Clinical Portal",
    ])
    expect(cardLink("NHS Wales App")).toHaveAccessibleDescription(
      "Public Services Public Health",
    )
    expect(cardLink("Cancer informatics")).toHaveAccessibleDescription(
      "Data & Analytics Not published",
    )
    // No family to name, and no tag in a view of only the reader's roadmaps.
    expect(cardLink("Welsh Clinical Portal")).not.toHaveAttribute(
      "aria-describedby",
    )
  })

  it("counts one roadmap, all published, in the singular", async () => {
    const { user } = await renderList({
      listed: roadmaps.map((roadmap) => ({
        ...roadmap,
        published: true,
        canEdit: roadmap.id === "nhs-wales-app",
      })),
    })
    await main().findAllByRole("list")

    await user.click(choice("Assigned to you (1)"))

    expect(
      main().getByText("Showing 1 roadmap assigned to you"),
    ).toBeInTheDocument()
  })

  it("names no family where no roadmap of the list has one, as the list then has no family headings (D10)", async () => {
    const { user } = await renderList({
      listed: [
        createTestRoadmap("producta", "Product A roadmap", {
          category: { en: "Public Health", cy: "" },
        }),
        createTestRoadmap("productb", "Product B roadmap"),
      ],
    })
    await main().findAllByRole("list")

    await user.click(choice("Assigned to you (2)"))

    expect(cardLink("Product A roadmap")).toHaveAccessibleDescription(
      "Public Health",
    )
  })

  it("is Welsh in Cymraeg, a family shown in English marked as English (D10)", async () => {
    const { user } = await renderList({ language: "cy" })
    await main().findAllByRole("list")

    expect(
      main().getByRole("heading", { level: 1, name: "Mapiau trywydd" }),
    ).toBeInTheDocument()
    const group = main().getByRole("group", { name: "Golwg mapiau trywydd" })
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Pob map trywydd (5)", "Neilltuwyd i chi (3)"])
    expect(cardLink("NHS Wales App")).toHaveAccessibleDescription(
      "Iechyd y Cyhoedd Neilltuwyd i chi",
    )

    await user.click(within(group).getByRole("button", { name: /^Neilltuwyd/ }))

    expect(
      main().getByText(
        "Yn dangos 3 map trywydd a neilltuwyd i chi, 1 heb ei gyhoeddi",
      ),
    ).toBeInTheDocument()
    expect(cardLink("NHS Wales App")).toHaveAccessibleDescription(
      "Gwasanaethau Cyhoeddus Iechyd y Cyhoedd",
    )
    const family = within(
      cardLink("Cancer informatics").closest("li") ?? document.body,
    ).getByText("Data & Analytics")
    expect(family).toHaveAttribute("lang", "en")
  })

  it("keeps the view chosen while the reader opens a roadmap and comes back", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { user } = await renderList()
    await main().findAllByRole("list")
    await user.click(choice(/^Assigned to you/))

    await user.click(cardLink("NHS Wales App"))
    await main().findByRole("heading", { level: 1, name: "NHS Wales App" })
    await user.click(navigation().getByRole("link", { name: "All roadmaps" }))

    expect(await main().findByRole("group")).toBeInTheDocument()
    expect(choice(/^Assigned to you/)).toHaveAttribute("aria-pressed", "true")
    expect(cardNames()).toHaveLength(3)
  })

  it("goes back to every roadmap for another person", async () => {
    const { user, authClient } = await renderList()
    await main().findAllByRole("list")
    await user.click(choice(/^Assigned to you/))

    act(() => {
      authClient.setState(
        apiConnected(
          sessionWith([...PRODUCT_LEAD], {
            personId: "5b8e1f27-4d3c-4a9b-8e6f-2c1d0e9f8a70",
          }),
        ),
      )
    })

    expect(
      await main().findByRole("button", { name: /^All roadmaps/ }),
    ).toHaveAttribute("aria-pressed", "true")
  })

  it("goes back to every roadmap once the role no longer offers the choice, even when it does again", async () => {
    const { user, authClient } = await renderList()
    await main().findAllByRole("list")
    await user.click(choice(/^Assigned to you/))

    act(() => {
      authClient.setState(apiConnected(sessionWith(["roadmaps:create"])))
    })
    expect(main().queryByRole("group")).not.toBeInTheDocument()
    expect(cardNames()).toHaveLength(5)

    act(() => {
      authClient.setState(apiConnected(productLead))
    })
    expect(choice(/^All roadmaps/)).toHaveAttribute("aria-pressed", "true")
  })

  it("goes back to every roadmap once the list is read with none, even when some come back", async () => {
    const { user, repository, queryClient } = await renderList()
    await main().findAllByRole("list")
    await user.click(choice(/^Assigned to you/))
    const removed: Roadmap[] = []

    repository.coLead((listed) => {
      removed.push(...listed.splice(0))
    })
    await readAgain(queryClient)
    expect(
      await main().findByRole("heading", { name: "No roadmaps yet" }),
    ).toBeInTheDocument()

    repository.coLead((listed) => {
      listed.push(...removed)
    })
    await readAgain(queryClient)
    expect(
      await main().findByRole("button", { name: /^All roadmaps/ }),
    ).toHaveAttribute("aria-pressed", "true")
  })

  it("goes back to every roadmap in another tenant, and on coming back", async () => {
    const otherTenant: TenantMembership = {
      ...membership,
      tenantId: "a1b2c3d4-0000-4000-8000-000000000009",
      tenantSlug: "cwm-aur",
      name: { en: "Cwm Aur", cy: "Cwm Aur" },
      permissions: [...PRODUCT_LEAD],
    }
    const both = createTestApiSession({
      memberships: [
        { ...membership, permissions: [...PRODUCT_LEAD] },
        otherTenant,
      ],
    })
    const { user, router } = await renderList({ session: both })
    await main().findAllByRole("list")
    await user.click(choice(/^Assigned to you/))

    await act(() =>
      router.navigate({
        to: "/$tenantSlug",
        params: { tenantSlug: "cwm-aur" },
      }),
    )
    expect(
      await main().findByRole("button", { name: /^All roadmaps/ }),
    ).toHaveAttribute("aria-pressed", "true")

    await act(() =>
      router.navigate({ to: "/$tenantSlug", params: { tenantSlug: "dhcw" } }),
    )
    expect(
      await main().findByRole("button", { name: /^All roadmaps/ }),
    ).toHaveAttribute("aria-pressed", "true")
  })
})

describe("A Product Lead assigned no roadmap (STY-196 S3)", () => {
  const noneAssigned = roadmaps.map((roadmap) => ({
    ...roadmap,
    canEdit: false,
    canPublish: false,
  }))

  it("opens on every roadmap, offers Assigned to you (0), and says how to be assigned one there", async () => {
    const { user } = await renderList({ listed: noneAssigned })
    await main().findAllByRole("list")
    expect(choice("All roadmaps (5)")).toHaveAttribute("aria-pressed", "true")

    await user.click(choice("Assigned to you (0)"))

    expect(
      main().getByRole("heading", {
        level: 2,
        name: "No roadmaps assigned to you yet",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByText(
        "Add a roadmap, or ask an assigned lead or an admin to add you to one.",
      ),
    ).toBeInTheDocument()
    expect(main().queryByRole("list")).not.toBeInTheDocument()
  })

  it("suggests adding a roadmap only to a member who may", async () => {
    const { user } = await renderList({
      listed: noneAssigned,
      session: sessionWith(["roadmaps:edit"]),
    })
    await main().findAllByRole("list")

    await user.click(choice("Assigned to you (0)"))

    expect(
      main().getByText(
        "Ask an assigned lead or an admin to add you to a roadmap.",
      ),
    ).toBeInTheDocument()
    expect(main().queryByRole("button", { name: "Add a roadmap" })).toBeNull()
  })

  it("goes back to every roadmap with Show all roadmaps, focus on its switch", async () => {
    const { user } = await renderList({ listed: noneAssigned })
    await main().findAllByRole("list")
    await user.click(choice("Assigned to you (0)"))

    await user.click(main().getByRole("button", { name: "Show all roadmaps" }))

    expect(choice("All roadmaps (5)")).toHaveAttribute("aria-pressed", "true")
    expect(choice("All roadmaps (5)")).toHaveFocus()
    expect(cardNames()).toHaveLength(5)
  })

  it("offers no switch where the organisation has no roadmaps", async () => {
    await renderList({ listed: [] })

    expect(
      await main().findByRole("heading", { name: "No roadmaps yet" }),
    ).toBeInTheDocument()
    expect(main().queryByRole("group")).not.toBeInTheDocument()
  })
})

describe("A roadmap whose access goes while narrowed to Assigned to you (STY-196 S5)", () => {
  it("leaves the view at once, dropping its private cue while its held edits stay reachable from every roadmap", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const item = "First now"
    const { user, router, repository, queryClient, heldState } =
      await renderList({
        items: {
          "nhs-wales-app": [createTestRoadmapItem(item, { id: "item-1" })],
        },
      })
    await main().findAllByRole("list")
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId: "nhs-wales-app" },
      }),
    )
    await screen.findByRole("heading", { level: 3, name: item })
    await editItemText(user, item, "Title", `${item}, edited`)
    await act(() =>
      router.navigate({ to: "/$tenantSlug", params: { tenantSlug: "dhcw" } }),
    )
    await main().findAllByRole("list")
    expect(
      navigation().getByRole("link", {
        name: "1 roadmap with your private edits or unpublished draft changes",
      }),
    ).toBeInTheDocument()
    await user.click(choice("Assigned to you (3)"))

    repository.coLead((listed) => {
      const lost = listed.find(({ id }) => id === "nhs-wales-app")
      if (lost) Object.assign(lost, { canEdit: false, canPublish: false })
    })
    await readAgain(queryClient)

    expect(
      await main().findByRole("button", { name: "Assigned to you (2)" }),
    ).toBeInTheDocument()
    expect(cardNames()).toEqual(["Cancer informatics", "Welsh Clinical Portal"])
    // Loss of edit access clears the private-edits cue immediately (STY-189 D12, STY-219 D1)
    // while keeping held local edits for recovery and the roadmap reachable from navigation
    // and All roadmaps.
    expect(
      navigation().queryByRole("link", {
        name: /your private edits|unpublished draft changes/i,
      }),
    ).not.toBeInTheDocument()
    expect(
      navigation().getByRole("link", { name: "NHS Wales App" }),
    ).toBeInTheDocument()
    expect(
      heldState.pendingChanges
        .storeFor("dhcw")
        .getSnapshot()
        .changes.has("nhs-wales-app"),
    ).toBe(true)

    await user.click(choice("All roadmaps (5)"))
    expect(cardLink("NHS Wales App")).toBeInTheDocument()
  })
})

describe("No switch or tag to a member who may edit every roadmap, or none (STY-196 S8, D19)", () => {
  it.each([
    ["an Admin", sessionWith(["roadmaps:create", "roadmaps:edit-any"])],
    ["a Viewer", sessionWith([])],
  ])("to %s", async (_name, session) => {
    await renderList({ session })
    await main().findAllByRole("list")

    expect(
      main().getByRole("heading", { level: 1, name: "Roadmaps" }),
    ).toBeInTheDocument()
    expect(main().queryByRole("group")).not.toBeInTheDocument()
    expect(main().queryByText("Assigned to you")).not.toBeInTheDocument()
  })

  it("in Sheets mode, where the title stays Your roadmaps and cards keep the public product lead", async () => {
    await renderWithProviders({
      authState: connected,
      roadmaps: [
        createTestRoadmap("producta", "Product A roadmap", {
          productLead: "Alex Jones",
        }),
      ],
    })
    await main().findAllByRole("list")

    expect(
      main().getByRole("heading", { level: 1, name: "Your roadmaps" }),
    ).toBeInTheDocument()
    expect(main().queryByRole("group")).not.toBeInTheDocument()
    expect(main().queryByText("Assigned to you")).not.toBeInTheDocument()
    expect(
      main().getByText("Public product lead: Alex Jones"),
    ).toBeInTheDocument()
  })
})
