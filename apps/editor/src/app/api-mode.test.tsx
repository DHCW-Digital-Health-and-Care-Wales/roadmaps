import { screen, within } from "@testing-library/react"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import type { RoadmapRepositoryFor } from "@/features/roadmaps/roadmap-repository-context"
import type { Language } from "@/i18n"
import {
  ApiRoadmapRepository,
  createApiHttpClient,
} from "@/infrastructure/roadmaps-api"
import { createTestRoadmapResponse } from "@/infrastructure/roadmaps-api/testing/roadmap-response"
import { DESKTOP_WIDTH } from "@/lib/use-media-query"
import { matchMediaQueries } from "@/test/media-query"
import { server } from "@/test/msw-server"
import { renderWithProviders } from "@/test/render-with-providers"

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
        nameEn: "Cwm Aur",
        nameCy: "Cwm Aur",
      },
    ]),
  }),
)

/** Serves each tenant's roadmaps, recording the path of every API call the tab makes. */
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
  )
  return paths
}

/** API mode's repositories over the real HTTP client, one per tenant, none outside. */
function apiRepositories(): RoadmapRepositoryFor {
  const http = createApiHttpClient({
    personId: () => null,
    onPersonMismatch: () => undefined,
    onActivity: () => undefined,
  })
  const repositories = new Map<string, RoadmapRepository>()
  return (tenantSlug) => {
    if (tenantSlug === null) return null
    const repository =
      repositories.get(tenantSlug) ??
      new ApiRoadmapRepository({ http, tenantSlug })
    repositories.set(tenantSlug, repository)
    return repository
  }
}

function renderApi(
  path: string,
  {
    authState = apiConnected(),
    language = "en",
  }: { authState?: AuthState; language?: Language } = {},
) {
  return renderWithProviders({
    path,
    authMode: "api",
    authState,
    language,
    repositoryFor: apiRepositories(),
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

    await renderApi("/dhcw/")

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
    ).toHaveAttribute("href", "/dhcw/roadmaps/national-data-resource")
  })

  it("shows Welsh content in Welsh, and English where there is no Welsh", async () => {
    serveRoadmaps()

    await renderApi("/dhcw/", { language: "cy" })

    expect(
      await main().findByRole("link", { name: /Ap GIG Cymru/ }),
    ).toBeInTheDocument()
    expect(
      main().getByText("National Data Resource").closest("[lang]"),
    ).toHaveAttribute("lang", "en")
  })

  it("opens a listed roadmap's page, whose items are not available yet (D3)", async () => {
    serveRoadmaps()

    await renderApi("/dhcw/roadmaps/nhs-wales-app")

    expect(
      await main().findByRole("heading", { level: 1, name: "NHS Wales App" }),
    ).toBeInTheDocument()
    const title = await main().findByText("Not available yet")
    expect(title.closest("[role=status]")).toHaveTextContent(
      "This part of the editor isn't available yet.",
    )
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })

  it("says a roadmap the tenant doesn't list is not found (D3)", async () => {
    serveRoadmaps()

    await renderApi("/dhcw/roadmaps/not-listed")

    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "Roadmap not found",
      }),
    ).toBeInTheDocument()
  })

  it("shows the families as not available yet, calmly", async () => {
    serveRoadmaps()

    await renderApi("/dhcw/families")

    const title = await main().findByText("Not available yet")
    expect(title.closest("[role=status]")).toHaveTextContent(
      "This part of the editor isn't available yet.",
    )
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })
})

describe("API mode's roadmap reads, bound to the tab's tenant (STY-117 S1)", () => {
  it("reads another tenant's roadmaps from that tenant once the tab moves to it, never showing the first's", async () => {
    const paths = serveRoadmaps()
    const { router } = await renderApi("/dhcw/", { authState: twoTenants })
    expect(await main().findByText(/^3 roadmaps/)).toBeInTheDocument()

    await router.navigate({
      to: "/$tenantSlug",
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

    const { queryClient } = await renderApi("/", {
      authState: apiConnected(createTestApiSession({ memberships: [] })),
    })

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
