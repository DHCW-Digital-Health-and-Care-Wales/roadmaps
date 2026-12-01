import { delay, HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiRoadmapRepository } from "./api-roadmap-repository"
import { createTestRoadmapResponse } from "./testing/roadmap-response"

const roadmap = createTestRoadmap("producta", "Product A roadmap")

const response = createTestRoadmapResponse()
const ROADMAP_ID = response.id
const FAMILY_ID = response.family?.id ?? null
const CATEGORY_ID = response.category?.id ?? null

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => null,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiRoadmapRepository({ http: client, tenantSlug })
}

/** Answers the tenant's roadmap list with `answer`, recording each request's path. */
function answerRoadmaps(
  answer: () => Response | Promise<Response>,
  path = "/api/v1/tenants/dhcw/roadmaps",
): string[] {
  const paths: string[] = []
  server.use(
    http.get(path, ({ request }) => {
      paths.push(new URL(request.url).pathname)
      return answer()
    }),
  )
  return paths
}

function envelope(status: number, code: string): Response {
  return HttpResponse.json({ detail: "d", code, params: {} }, { status })
}

describe("ApiRoadmapRepository.listRoadmaps (S2)", () => {
  it("lists the tenant's roadmaps, mapped to the domain's", async () => {
    answerRoadmaps(() =>
      HttpResponse.json({ roadmaps: [createTestRoadmapResponse()] }),
    )

    await expect(repositoryFor().listRoadmaps()).resolves.toEqual([
      {
        id: "nhs-wales-app",
        itemsLocation: ROADMAP_ID,
        title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
        published: true,
        familyId: FAMILY_ID,
        family: {
          en: "Digital Services for the Public",
          cy: "Gwasanaethau Digidol i'r Cyhoedd",
        },
        colour: "#7b2d8e",
        categoryId: CATEGORY_ID,
        category: { en: "Public Health & Apps", cy: "" },
        copied: {
          family: {
            en: "Digital Services for the Public",
            cy: "Gwasanaethau Digidol i'r Cyhoedd",
          },
          colour: "#7b2d8e",
          category: "Public Health & Apps",
        },
        outOfStep: false,
        familyNotListed: false,
        statusLabel: { en: "Live", cy: "Byw" },
        productLead: "Ffion Morgan",
        lastUpdated: "2024-12-02",
        vision: { en: "Everyone can manage their health.", cy: "" },
        serviceDescription: {
          en: "The national app.",
          cy: "Yr ap cenedlaethol.",
        },
      } satisfies Roadmap,
    ])
  })

  it("maps a roadmap with no family, category or optional text to nulls, in English alone", async () => {
    answerRoadmaps(() =>
      HttpResponse.json({
        roadmaps: [
          createTestRoadmapResponse({
            slug: "national-data-resource",
            title: { en: "National Data Resource", cy: null },
            published: false,
            family: null,
            category: null,
            statusLabel: null,
            productLead: null,
            lastUpdated: null,
            vision: null,
            serviceDescription: null,
          }),
        ],
      }),
    )

    await expect(repositoryFor().listRoadmaps()).resolves.toEqual([
      createTestRoadmap("national-data-resource", "National Data Resource", {
        itemsLocation: ROADMAP_ID,
        published: false,
      }),
    ])
  })

  it("shows the interface's colour for a family colour that is not lower-case #rrggbb", async () => {
    answerRoadmaps(() =>
      HttpResponse.json({
        roadmaps: [
          createTestRoadmapResponse({
            family: {
              id: "5b0f1c2a-1d2e-4f30-8a41-000000000009",
              name: { en: "Family", cy: null },
              colour: "url(https://example.test/)",
            },
          }),
        ],
      }),
    )

    const [listed] = await repositoryFor().listRoadmaps()

    expect(listed?.colour).toBeNull()
    expect(listed?.copied.colour).toBeNull()
  })

  it("keeps the API's order, and lists none when the tenant has none", async () => {
    const order = ["b", "a", "c"]
    answerRoadmaps(() =>
      HttpResponse.json({
        roadmaps: order.map((slug) => createTestRoadmapResponse({ slug })),
      }),
    )
    const listed = await repositoryFor().listRoadmaps()
    expect(listed.map(({ id }) => id)).toEqual(order)

    answerRoadmaps(() => HttpResponse.json({ roadmaps: [] }))
    await expect(repositoryFor().listRoadmaps()).resolves.toEqual([])
  })

  it("names its tenant as one encoded path segment", async () => {
    const paths = answerRoadmaps(
      () => HttpResponse.json({ roadmaps: [] }),
      "/api/v1/tenants/:tenantSlug/roadmaps",
    )

    await repositoryFor("a b%2F").listRoadmaps()

    expect(paths).toEqual(["/api/v1/tenants/a%20b%252F/roadmaps"])
  })

  it("refuses a tenant slug that would leave its path, sending nothing", async () => {
    const paths = answerRoadmaps(
      () => HttpResponse.json({ roadmaps: [] }),
      "/api/v1/*",
    )

    await expect(repositoryFor("..").listRoadmaps()).rejects.toThrow(TypeError)
    expect(paths).toEqual([])
  })

  it.each([
    [
      "a refusal, through the API's error envelope",
      () => envelope(403, "authz.forbidden"),
      { kind: "forbidden", status: 403, retryable: false },
    ],
    [
      "an answer outside the contract",
      () => HttpResponse.json({ roadmaps: [{ slug: "x" }] }),
      { kind: "invalid-response", retryable: false },
    ],
    [
      "a request that did not complete",
      () => HttpResponse.error(),
      { kind: "network", retryable: true },
    ],
  ])("rejects %s", async (_name, answer, expected) => {
    answerRoadmaps(answer)

    const error: unknown = await repositoryFor()
      .listRoadmaps()
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject(expected)
  })

  it("rejects with the abort reason once cancelled", async () => {
    answerRoadmaps(async () => {
      await delay("infinite")
      return HttpResponse.json({ roadmaps: [] })
    })
    const controller = new AbortController()
    const reason = new DOMException("Cancelled", "AbortError")

    const listing = repositoryFor().listRoadmaps({ signal: controller.signal })
    controller.abort(reason)

    await expect(listing).rejects.toBe(reason)
  })
})

/** Every repository method the API does not serve yet, with arguments of the right shape. */
const STUBBED: Record<
  Exclude<keyof RoadmapRepository, "listRoadmaps">,
  (
    repository: RoadmapRepository,
    options: RepositoryReadOptions,
  ) => Promise<unknown>
> = {
  listFamilies: (r, o) => r.listFamilies(o),
  listCategories: (r, o) => r.listCategories(o),
  listOrganisations: (r, o) => r.listOrganisations(o),
  listRoadmapItems: (r, o) => r.listRoadmapItems("producta", o),
  publishRoadmapChanges: (r, o) =>
    r.publishRoadmapChanges("producta", { items: new Map() } as never, o),
  addRoadmap: (r, o) => r.addRoadmap({} as never, o),
  addFamily: (r, o) => r.addFamily({} as never, o),
  changeFamily: (r, o) => r.changeFamily({} as never, o),
  matchRoadmapToLists: (r, o) => r.matchRoadmapToLists(roadmap, o),
  setRoadmapPublished: (r, o) => r.setRoadmapPublished(roadmap, {} as never, o),
}

describe("ApiRoadmapRepository, the calls the API does not serve yet (STY-107 S4)", () => {
  it.each(Object.entries(STUBBED))(
    "rejects %s as not implemented, not to be retried",
    async (_name, call) => {
      const error: unknown = await call(repositoryFor(), {}).catch(
        (reason: unknown) => reason,
      )

      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({ kind: "not-implemented", retryable: false })
    },
  )

  it.each(Object.entries(STUBBED))(
    "rejects %s with the abort reason once cancelled (STY-107 D15)",
    async (_name, call) => {
      const reason = new DOMException("Cancelled", "AbortError")

      await expect(
        call(repositoryFor(), { signal: AbortSignal.abort(reason) }),
      ).rejects.toBe(reason)
    },
  )
})
