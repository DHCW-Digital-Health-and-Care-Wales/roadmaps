import { screen, within } from "@testing-library/svelte"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import type { Component } from "svelte"
import { describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import HomePage from "@/features/home/pages/home-page.svelte"
import MembersPage from "@/features/members/pages/members-page.svelte"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import FamiliesPage from "@/features/roadmaps/pages/families-page.svelte"
import RoadmapDetailPage from "@/features/roadmaps/pages/roadmap-detail-page.svelte"
import RoadmapsPage from "@/features/roadmaps/pages/roadmaps-page.svelte"
import { createApiHttpClient } from "@/infrastructure/roadmaps-api"
import { createTestRoadmapItemResponse } from "@/infrastructure/roadmaps-api/testing/roadmap-item-response"
import { createTestRoadmapResponse } from "@/infrastructure/roadmaps-api/testing/roadmap-response"
import { DESKTOP_WIDTH, TABLET_WIDTH } from "@/lib/media-queries"
import { matchMediaQueries } from "@/test/media-query"
import { server } from "@/test/msw-server"
import { NAMES_THE_SPREADSHEET } from "@/test/names-the-spreadsheet"
import {
  renderWithProviders,
  type PageLocationOptions,
} from "@/test/render-with-providers"

import { apiMembersRepositoryFor, apiRoadmapRepositoryFor } from "./composition"

const singleRecord = {
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000011",
  name: { en: "Single Record", cy: "Cofnod Sengl" },
  colour: "#12a3c9",
}

/** The tenants' roadmaps, as the API lists them, by tenant. */
const LISTED = {
  dhcw: [
    createTestRoadmapResponse(),
    createTestRoadmapResponse({
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000012",
      slug: "welsh-clinical-portal",
      title: { en: "Welsh Clinical Portal", cy: null },
      family: singleRecord,
    }),
    createTestRoadmapResponse({
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000013",
      slug: "national-data-resource",
      title: { en: "National Data Resource", cy: null },
      published: false,
      family: null,
      category: null,
    }),
  ],
  "cwm-aur": [
    createTestRoadmapResponse({
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000014",
      slug: "district-nursing",
      title: { en: "District Nursing", cy: "Nyrsio Ardal" },
    }),
  ],
} as const

const { memberships } = createTestApiSession()
const twoTenants = apiConnected(
  createTestApiSession({
    memberships: memberships.flatMap((dhcw) => [
      dhcw,
      {
        ...dhcw,
        tenantId: "a1b2c3d4-0000-4000-8000-000000000004",
        tenantSlug: "cwm-aur",
        name: { en: "Cwm Aur", cy: "Cwm Aur" },
      },
    ]),
  }),
)

const allWales = {
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000031",
  code: "National",
  shortName: "All Wales",
  name: { en: "All Wales", cy: "Cymru gyfan" },
  national: true,
}

/** Each tenant's lists, as the API lists them: the same for every tenant here. */
const LISTS = {
  families: [singleRecord],
  categories: [
    {
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000021",
      name: { en: "Public Health & Apps", cy: "Iechyd y Cyhoedd ac Apiau" },
    },
  ],
  organisations: [allWales],
}

/** The NHS Wales App's items, as the API lists them. */
const ITEMS = [
  createTestRoadmapItemResponse({
    title: {
      en: "Book GP appointments",
      cy: "Trefnu apwyntiadau meddyg teulu",
    },
    tags: [
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000201",
        name: { en: "Accessibility", cy: null },
      },
    ],
    organisationIds: [allWales.id],
  }),
]

/**
 * Serves each tenant's roadmaps and lists, and the NHS Wales App's items, recording the
 * path of every API call the tab makes.
 */
function serveRoadmaps(): string[] {
  const paths: string[] = []
  server.use(
    http.all("/api/v1/*", ({ request }) => {
      paths.push(new URL(request.url).pathname)
    }),
    http.get("/api/v1/tenants/:tenantSlug/roadmaps", ({ params }) => {
      const [, roadmaps = []] =
        Object.entries(LISTED).find(([slug]) => slug === params.tenantSlug) ??
        []
      return HttpResponse.json({ roadmaps })
    }),
    ...(["families", "categories", "organisations"] as const).map((list) =>
      http.get(`/api/v1/tenants/:tenantSlug/${list}`, () =>
        HttpResponse.json({ [list]: LISTS[list] }),
      ),
    ),
    http.get(
      "/api/v1/tenants/:tenantSlug/roadmaps/:roadmapId/items",
      ({ params }) =>
        HttpResponse.json({
          items: params.roadmapId === LISTED.dhcw[0].id ? ITEMS : [],
          revision: 4,
        }),
    ),
  )
  return paths
}

/** API mode's repositories, as the composition makes them, over the real HTTP client. */
function apiRepositories() {
  const client = createApiHttpClient({
    personId: () => null,
    onPersonMismatch: () => undefined,
    onActivity: () => undefined,
  })
  return {
    repositoryFor: apiRoadmapRepositoryFor(client),
    membersRepositoryFor: apiMembersRepositoryFor(client),
  }
}

function renderApi(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Svelte components with props.
  component: Component<any>,
  location: PageLocationOptions = {},
  authState: AuthState = apiConnected(),
) {
  return renderWithProviders(component, {
    ...location,
    authMode: "api",
    authState,
    ...apiRepositories(),
  })
}

function main() {
  return within(screen.getByRole("main"))
}

/** Each heading of the roadmap list with the titles of the roadmaps it names. */
function groups() {
  return main()
    .getAllByRole("heading", { level: 2 })
    .map((heading) => ({
      heading: heading.textContent,
      titles: within(main().getByRole("list", { name: heading.textContent }))
        .getAllByRole("link")
        .map((link) => link.getAttribute("title")),
    }))
}

describe("API mode's roadmaps, read from the tenant (STY-117 S3)", () => {
  it("lists the tenant's roadmaps by family, in the page and the navigation", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    serveRoadmaps()

    renderApi(RoadmapsPage, {
      url: "/dhcw/",
      routeId: "/[tenantSlug]",
      params: { tenantSlug: "dhcw" },
    })

    expect(
      await main().findByText("3 roadmaps, 1 not published"),
    ).toBeInTheDocument()
    expect(groups()).toEqual([
      {
        heading: "Digital Services for the Public",
        titles: ["NHS Wales App"],
      },
      { heading: "Single Record", titles: ["Welsh Clinical Portal"] },
      { heading: "No product family", titles: ["National Data Resource"] },
    ])
    expect(main().getByText("Not published")).toBeInTheDocument()
    const navigation = screen.getByRole("navigation", { name: "Roadmaps" })
    expect(
      within(navigation).getByRole("link", { name: /National Data Resource/ }),
    ).toHaveAttribute("href", "#/dhcw/roadmaps/national-data-resource")
  })

  it("opens a listed roadmap's page with its items, read from the API by its UUID (STY-138)", async () => {
    const paths = serveRoadmaps()

    renderApi(RoadmapDetailPage, {
      url: "/dhcw/roadmaps/nhs-wales-app",
      routeId: "/[tenantSlug]/roadmaps/[roadmapId]",
      params: { tenantSlug: "dhcw", roadmapId: "nhs-wales-app" },
    })

    expect(
      await main().findByRole("heading", { level: 1, name: "NHS Wales App" }),
    ).toBeInTheDocument()
    expect(
      await main().findByRole("heading", {
        level: 3,
        name: "Book GP appointments",
      }),
    ).toBeInTheDocument()
    expect(main().getByText("Accessibility")).toBeInTheDocument()
    expect(main().getByText("All Wales")).toBeInTheDocument()
    expect(main().queryByText("Not available yet")).not.toBeInTheDocument()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    expect(paths).toContain(
      `/api/v1/tenants/dhcw/roadmaps/${LISTED.dhcw[0].id}/items`,
    )
  })

  it("shows an empty roadmap's page with no items yet (STY-138)", async () => {
    serveRoadmaps()

    renderApi(RoadmapDetailPage, {
      url: "/dhcw/roadmaps/national-data-resource",
      routeId: "/[tenantSlug]/roadmaps/[roadmapId]",
      params: { tenantSlug: "dhcw", roadmapId: "national-data-resource" },
    })

    expect(await main().findByText("No items yet")).toBeInTheDocument()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })

  it("shows the tenant's families, categories and organisations, read-only to a Product Lead (STY-133)", async () => {
    serveRoadmaps()

    renderApi(FamiliesPage, {
      url: "/dhcw/families",
      routeId: "/[tenantSlug]/families",
      params: { tenantSlug: "dhcw" },
    })

    expect(
      await main().findByRole("heading", { level: 3, name: "Single Record" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Welsh Clinical Portal" }),
    ).toBeInTheDocument()
    expect(main().getByText("Public Health & Apps")).toBeInTheDocument()
    expect(main().getByText(/^All Wales \(National\)$/)).toBeInTheDocument()
    expect(
      main().getByText("Only admins can add or change families."),
    ).toBeInTheDocument()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })
})

describe("API mode's roadmap reads, bound to the tab's tenant (STY-117 S1)", () => {
  it("reads another tenant's roadmaps from that tenant once the tab moves to it, never showing the first's", async () => {
    const paths = serveRoadmaps()
    const { visit } = renderApi(
      RoadmapsPage,
      {
        url: "/dhcw/",
        routeId: "/[tenantSlug]",
        params: { tenantSlug: "dhcw" },
      },
      twoTenants,
    )
    expect(await main().findByText(/^3 roadmaps/)).toBeInTheDocument()

    await visit(RoadmapsPage, {
      url: "/cwm-aur/",
      routeId: "/[tenantSlug]",
      params: { tenantSlug: "cwm-aur" },
    })

    expect(await main().findByText("1 roadmap")).toBeInTheDocument()
    expect(main().getByRole("link", { name: /District Nursing/ })).toBeVisible()
    expect(main().queryByText("NHS Wales App")).not.toBeInTheDocument()
    expect(paths).toEqual([
      "/api/v1/tenants/dhcw/roadmaps",
      "/api/v1/tenants/cwm-aur/roadmaps",
    ])
  })

  it("reads no roadmaps for a person with no tenant (S1)", async () => {
    const paths = serveRoadmaps()

    const { queryClient } = renderApi(
      HomePage,
      { url: "/", routeId: "/" },
      apiConnected(createTestApiSession({ memberships: [] })),
    )

    expect(
      await main().findByRole("heading", { name: "No organisation access" }),
    ).toBeInTheDocument()
    // The list the disconnect question names roadmaps from, outside any tenant: never run.
    expect(
      queryClient.getQueryState(roadmapKeysFor(null).list()),
    ).toMatchObject({ status: "pending", fetchStatus: "idle" })
    expect(paths).toEqual([])
  })
})

describe("API mode's roadmap messages, naming neither Google nor a spreadsheet (DEF-046)", () => {
  // Each message's cases, in both languages, are `failure-messages.test.ts`'s and
  // `roadmaps-page.test.ts`'s; these wire them through the API's adapter.
  it("says a tenant with no roadmaps has none yet (S1)", async () => {
    server.use(
      http.get("/api/v1/tenants/:tenantSlug/roadmaps", () =>
        HttpResponse.json({ roadmaps: [] }),
      ),
    )

    renderApi(RoadmapsPage, {
      url: "/dhcw/",
      routeId: "/[tenantSlug]",
      params: { tenantSlug: "dhcw" },
    })

    expect(
      await main().findByRole("heading", { name: "No roadmaps yet" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("main")).not.toHaveTextContent(
      NAMES_THE_SPREADSHEET,
    )
  })

  it("sends a member the API refuses the list to an admin (S1)", async () => {
    server.use(
      http.get("/api/v1/tenants/:tenantSlug/roadmaps", () =>
        HttpResponse.json(
          { code: "authz.forbidden", detail: "authz.forbidden", params: {} },
          { status: 403 },
        ),
      ),
    )

    renderApi(RoadmapsPage, {
      url: "/dhcw/",
      routeId: "/[tenantSlug]",
      params: { tenantSlug: "dhcw" },
    })

    expect(await main().findByRole("alert")).toHaveTextContent(
      "You don't have access to this organisation's roadmaps. Ask an admin for access.",
    )
  })
})

describe("API mode's members directory (STY-178)", () => {
  it("leads from the navigation, beneath the families, to the tenant's members", async () => {
    matchMediaQueries(DESKTOP_WIDTH, TABLET_WIDTH)
    serveRoadmaps()
    const session = apiConnected().session
    server.use(
      http.get("/api/v1/tenants/dhcw/members", () =>
        HttpResponse.json({
          members: [
            {
              personId: session.personId,
              displayName: session.displayName,
              role: session.memberships[0]?.role,
              management: null,
            },
          ],
        }),
      ),
    )
    const { visit } = renderApi(RoadmapsPage, {
      url: "/dhcw/",
      routeId: "/[tenantSlug]",
      params: { tenantSlug: "dhcw" },
    })
    const navigation = within(
      screen.getByRole("navigation", { name: "Roadmaps" }),
    )

    expect(
      navigation
        .getAllByRole("link")
        .slice(-2)
        .map((link) => link.textContent),
    ).toEqual(["Families, categories and organisations", "Members"])
    expect(navigation.getByRole("link", { name: "Members" })).toHaveAttribute(
      "href",
      "#/dhcw/members",
    )

    await visit(MembersPage, {
      url: "/dhcw/members",
      routeId: "/[tenantSlug]/members",
      params: { tenantSlug: "dhcw" },
    })

    const table = await main().findByRole("table", { name: "Members" })
    expect(within(table).getByText(session.displayName)).toBeInTheDocument()
    expect(navigation.getByRole("link", { name: "Members" })).toHaveAttribute(
      "aria-current",
      "page",
    )
  })
})
