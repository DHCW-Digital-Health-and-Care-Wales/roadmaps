import type { RoadmapResponse } from "@roadmaps/api-types"
import { delay, HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { FamilyEdit } from "@/domain/roadmap/family-changes"
import type { NewRoadmapInput } from "@/domain/roadmap/new-roadmap"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { PublishedStateChange } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiRoadmapRepository } from "./api-roadmap-repository"
import {
  createRoadmapItemsRevisionStore,
  type RoadmapItemsRevisionStore,
} from "./roadmap-items-revisions"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import { createTestRoadmapResponse } from "./testing/roadmap-response"

const roadmap = createTestRoadmap("producta", "Product A roadmap")

const response = createTestRoadmapResponse()
const ROADMAP_ID = response.id
const FAMILY_ID = response.family?.id ?? null
const CATEGORY_ID = response.category?.id ?? null

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"

function repositoryFor(
  tenantSlug = "dhcw",
  itemsRevisions?: RoadmapItemsRevisionStore,
) {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiRoadmapRepository({ http: client, tenantSlug, itemsRevisions })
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

// Each method's own mapping, outcomes and retries are held here. What the shared seams do
// is held once on them: a refusal's, a lost request's and a cancelled call's error and the
// path guard on `createApiHttpClient` (`api-http-client.test.ts`), each code's kind on
// `toApiError` (`api-error.test.ts`), the replay on `sendReplayingOnce`
// (`send-replaying-once.test.ts`), and the settling of a lost write and the input checks
// in `new-roadmap.test.ts` and `family-changes.test.ts`. A method keeps one test of each
// it is wired to: an answer outside its own contract, its cancellation, and a write's
// failure, sent once.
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
        canEdit: true,
        canPublish: true,
        hasScratch: false,
        draftStatus: {
          latestSnapshotId: response.latestSnapshot.id,
          publication: {
            snapshotId: response.latestSnapshot.id,
            publishedAt: response.publication?.publishedAt ?? "",
          },
          hasUnpublishedChanges: false,
        },
      } satisfies Roadmap,
    ])
  })

  it.each([
    { canEdit: false, canPublish: false },
    { canEdit: true, canPublish: false },
    { canEdit: false, canPublish: true },
  ])(
    "gives each roadmap the caller's rights as the API answers them: %o (STY-139 S1)",
    async (rights) => {
      answerRoadmaps(() =>
        HttpResponse.json({ roadmaps: [createTestRoadmapResponse(rights)] }),
      )

      const [listed] = await repositoryFor().listRoadmaps()

      expect(listed).toMatchObject(rights)
    },
  )

  it.each([false, true])(
    "carries the caller's server scratch presence into the cached roadmap: hasScratch=%s (STY-183 D10)",
    async (hasScratch) => {
      answerRoadmaps(() =>
        HttpResponse.json({
          roadmaps: [createTestRoadmapResponse({ hasScratch })],
        }),
      )

      const [listed] = await repositoryFor().listRoadmaps()

      expect(listed?.hasScratch).toBe(hasScratch)
    },
  )

  it.each([
    {
      label: "published at latest snapshot",
      overrides: { hasUnpublishedChanges: false },
      expectedPublished: true,
      expectedDraftStatus: {
        latestSnapshotId: response.latestSnapshot.id,
        publication: {
          snapshotId: response.latestSnapshot.id,
          publishedAt: response.publication?.publishedAt ?? "",
        },
        hasUnpublishedChanges: false,
      },
    },
    {
      label: "published with unpublished draft changes",
      overrides: {
        latestSnapshot: {
          id: "5b0f1c2a-1d2e-4f30-8a41-000000000099",
          revision: 4,
        },
        hasUnpublishedChanges: true,
      },
      expectedPublished: true,
      expectedDraftStatus: {
        latestSnapshotId: "5b0f1c2a-1d2e-4f30-8a41-000000000099",
        publication: {
          snapshotId: response.latestSnapshot.id,
          publishedAt: response.publication?.publishedAt ?? "",
        },
        hasUnpublishedChanges: true,
      },
    },
    {
      label: "unpublished",
      overrides: { publication: null, hasUnpublishedChanges: false },
      expectedPublished: false,
      expectedDraftStatus: {
        latestSnapshotId: response.latestSnapshot.id,
        publication: null,
        hasUnpublishedChanges: false,
      },
    },
  ])(
    "maps draftStatus and derives published from publication !== null when $label (STY-222, STY-227 S1, STY-187 D7)",
    async ({ overrides, expectedPublished, expectedDraftStatus }) => {
      answerRoadmaps(() =>
        HttpResponse.json({
          roadmaps: [createTestRoadmapResponse(overrides)],
        }),
      )

      const [listed] = await repositoryFor().listRoadmaps()

      expect(listed?.published).toBe(expectedPublished)
      expect(listed?.draftStatus).toEqual(expectedDraftStatus)
    },
  )

  it("maps a roadmap with no family, category or optional text to nulls, in English alone", async () => {
    answerRoadmaps(() =>
      HttpResponse.json({
        roadmaps: [
          createTestRoadmapResponse({
            slug: "national-data-resource",
            title: { en: "National Data Resource", cy: null },
            publication: null,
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
        draftStatus: {
          latestSnapshotId: response.latestSnapshot.id,
          publication: null,
          hasUnpublishedChanges: false,
        },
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

  it("rejects an answer outside its contract", async () => {
    answerRoadmaps(() => HttpResponse.json({ roadmaps: [{ slug: "x" }] }))

    const error: unknown = await repositoryFor()
      .listRoadmaps()
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "invalid-response", retryable: false })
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

const FAMILIES = [
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000011",
    name: { en: "Single Record", cy: "Cofnod Sengl" },
    colour: "#12a3c9",
  },
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000012",
    name: { en: "Medicines & Diagnostics", cy: null },
    colour: "#006747",
  },
]
const CATEGORIES = [
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000021",
    name: { en: "Public Health & Apps", cy: "Iechyd y Cyhoedd ac Apiau" },
  },
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000022",
    name: { en: "GP & Community Services", cy: null },
  },
]
const ORGANISATIONS = [
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000031",
    code: "National",
    shortName: "All Wales",
    name: { en: "All Wales", cy: "Cymru gyfan" },
    national: true,
  },
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000032",
    code: "CAVUHB",
    shortName: "Cardiff and Vale",
    name: { en: "Cardiff and Vale University Health Board", cy: null },
    national: false,
  },
]

/** Answers one of the tenant's GETs with `answer`, recording each request. */
function answerGet(
  path: string,
  answer: () => Response | Promise<Response>,
): Request[] {
  const requests: Request[] = []
  server.use(
    http.get(path, ({ request }) => {
      requests.push(request)
      return answer()
    }),
  )
  return requests
}

describe("ApiRoadmapRepository.listFamilies, listCategories (STY-129 S1) and listOrganisations (STY-133 S1)", () => {
  it("lists the tenant's families, mapped to the domain's, in the API's order", async () => {
    const requests = answerGet("/api/v1/tenants/dhcw/families", () =>
      HttpResponse.json({ families: FAMILIES }),
    )

    await expect(repositoryFor().listFamilies()).resolves.toEqual([
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000011",
        name: { en: "Single Record", cy: "Cofnod Sengl" },
        colour: "#12a3c9",
      },
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000012",
        name: { en: "Medicines & Diagnostics", cy: "" },
        colour: "#006747",
      },
    ] satisfies Family[])
    // A GET changes nothing, so it asserts no person.
    expect(requests[0]?.headers.has("X-Roadmaps-Person-Id")).toBe(false)
  })

  it("leaves out a family whose colour is not lower-case #rrggbb, as nothing can show it", async () => {
    answerGet("/api/v1/tenants/dhcw/families", () =>
      HttpResponse.json({
        families: [
          { ...FAMILIES[0], colour: "url(https://example.test/)" },
          { ...FAMILIES[1], colour: "#00674G" },
          FAMILIES[1],
        ],
      }),
    )

    const families = await repositoryFor().listFamilies()

    expect(families.map(({ id }) => id)).toEqual([FAMILIES[1]?.id])
  })

  it("lists the tenant's categories, mapped to the domain's, in the API's order", async () => {
    answerGet("/api/v1/tenants/dhcw/categories", () =>
      HttpResponse.json({ categories: CATEGORIES }),
    )

    await expect(repositoryFor().listCategories()).resolves.toEqual([
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000021",
        name: { en: "Public Health & Apps", cy: "Iechyd y Cyhoedd ac Apiau" },
      },
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000022",
        name: { en: "GP & Community Services", cy: "" },
      },
    ] satisfies Category[])
  })

  it("lists the tenant's organisations, mapped to the domain's, in the API's order", async () => {
    const requests = answerGet("/api/v1/tenants/dhcw/organisations", () =>
      HttpResponse.json({ organisations: ORGANISATIONS }),
    )

    await expect(repositoryFor().listOrganisations()).resolves.toEqual([
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000031",
        code: "National",
        shortName: "All Wales",
        name: { en: "All Wales", cy: "Cymru gyfan" },
        national: true,
      },
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000032",
        code: "CAVUHB",
        shortName: "Cardiff and Vale",
        name: { en: "Cardiff and Vale University Health Board", cy: "" },
        national: false,
      },
    ] satisfies Organisation[])
    expect(requests[0]?.headers.has("X-Roadmaps-Person-Id")).toBe(false)
  })

  it("lists none when the tenant has none", async () => {
    answerGet("/api/v1/tenants/dhcw/families", () =>
      HttpResponse.json({ families: [] }),
    )
    answerGet("/api/v1/tenants/dhcw/categories", () =>
      HttpResponse.json({ categories: [] }),
    )
    answerGet("/api/v1/tenants/dhcw/organisations", () =>
      HttpResponse.json({ organisations: [] }),
    )

    await expect(repositoryFor().listFamilies()).resolves.toEqual([])
    await expect(repositoryFor().listCategories()).resolves.toEqual([])
    await expect(repositoryFor().listOrganisations()).resolves.toEqual([])
  })

  const LISTS = [
    [
      "families",
      (r: RoadmapRepository, o?: RepositoryReadOptions) => r.listFamilies(o),
    ],
    [
      "categories",
      (r: RoadmapRepository, o?: RepositoryReadOptions) => r.listCategories(o),
    ],
    [
      "organisations",
      (r: RoadmapRepository, o?: RepositoryReadOptions) =>
        r.listOrganisations(o),
    ],
  ] as const

  it.each(LISTS)(
    "rejects the %s on an answer outside its contract",
    async (list, call) => {
      answerGet(`/api/v1/tenants/dhcw/${list}`, () =>
        HttpResponse.json({ [list]: [{ id: "x" }] }),
      )

      const error: unknown = await call(repositoryFor()).catch(
        (reason: unknown) => reason,
      )

      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({
        kind: "invalid-response",
        retryable: false,
      })
    },
  )

  it.each(LISTS)(
    "rejects the %s with the abort reason once cancelled",
    async (list, call) => {
      answerGet(`/api/v1/tenants/dhcw/${list}`, async () => {
        await delay("infinite")
        return HttpResponse.json({})
      })
      const controller = new AbortController()
      const reason = new DOMException("Cancelled", "AbortError")

      const listing = call(repositoryFor(), { signal: controller.signal })
      controller.abort(reason)

      await expect(listing).rejects.toBe(reason)
    },
  )
})

const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const newRoadmap = (
  overrides: Partial<NewRoadmapInput> = {},
): NewRoadmapInput => ({
  title: "Community Nursing roadmap",
  shortName: "Community Nursing",
  familyId: FAMILIES[0]?.id ?? null,
  categoryId: null,
  productLead: "",
  ...overrides,
})

interface Sent {
  readonly body: Record<string, unknown>
  readonly headers: Headers
}

/**
 * Answers the tenant's `POST /roadmaps` with `answer`, given what was sent, recording
 * each request's headers and JSON body.
 */
function answerAdd(
  answer: (sent: Sent) => Response | Promise<Response>,
): Sent[] {
  const sent: Sent[] = []
  server.use(
    http.post("/api/v1/tenants/dhcw/roadmaps", async ({ request }) => {
      const each = {
        body: (await request.json()) as Record<string, unknown>,
        headers: request.headers,
      }
      sent.push(each)
      return answer(each)
    }),
  )
  return sent
}

/** The roadmap the API answers a create with: what was sent, not published. */
function created({ body }: Sent, overrides: Partial<RoadmapResponse> = {}) {
  return createTestRoadmapResponse({
    id: body.id as string,
    slug: "community-nursing",
    shortName: "Community Nursing",
    revision: 1,
    title: { en: "Community Nursing roadmap", cy: null },
    latestSnapshot: {
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000090",
      revision: 1,
    },
    publication: null,
    family: FAMILIES[0] ?? null,
    category: null,
    statusLabel: null,
    productLead: null,
    lastUpdated: null,
    vision: null,
    serviceDescription: null,
    ...overrides,
  })
}

function refusal(code: string, params: Record<string, unknown> = {}) {
  return HttpResponse.json({ detail: "d", code, params }, { status: 409 })
}

describe("ApiRoadmapRepository.addRoadmap (STY-129 S1)", () => {
  it("POSTs the checked input under a new UUIDv7 id and idempotency key, as the signed-in person", async () => {
    const sent = answerAdd((each) =>
      HttpResponse.json(created(each), { status: 201 }),
    )

    await repositoryFor().addRoadmap(
      newRoadmap({
        title: "  Community Nursing roadmap ",
        shortName: " Community Nursing",
        productLead: "  ",
      }),
    )

    const [{ body, headers } = expect.fail("nothing sent")] = sent
    expect(body).toEqual({
      id: expect.stringMatching(UUID7) as unknown,
      shortName: "Community Nursing",
      title: { en: "Community Nursing roadmap", cy: null },
      familyId: FAMILIES[0]?.id,
      categoryId: null,
      productLead: null,
    })
    expect(headers.get("Idempotency-Key")).toMatch(UUID)
    expect(headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
  })

  it("sends a product lead given, and a new id and key with each call", async () => {
    const sent = answerAdd((each) =>
      HttpResponse.json(created(each), { status: 201 }),
    )
    const repository = repositoryFor()

    await repository.addRoadmap(newRoadmap({ productLead: "Ffion Morgan" }))
    await repository.addRoadmap(newRoadmap())

    const [first, second] = sent
    expect(first?.body.productLead).toBe("Ffion Morgan")
    expect(second?.body.id).not.toBe(first?.body.id)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first?.headers.get("Idempotency-Key"),
    )
    expect(first?.body.id).not.toBe(first?.headers.get("Idempotency-Key"))
  })

  it("is added, as the API answers it: known by its slug, its items kept under its id", async () => {
    answerAdd((each) => HttpResponse.json(created(each), { status: 201 }))

    const outcome = await repositoryFor().addRoadmap(newRoadmap())

    expect(outcome).toEqual({
      status: "added",
      roadmap: expect.objectContaining({
        id: "community-nursing",
        itemsLocation: expect.stringMatching(UUID7) as unknown,
        title: { en: "Community Nursing roadmap", cy: "" },
        published: false,
        familyId: FAMILIES[0]?.id,
        colour: "#12a3c9",
        hasScratch: false,
      }) as unknown,
    })
  })

  it("is short-name-taken when the API finds the short name in use", async () => {
    answerAdd(() => refusal("roadmap.short_name_taken"))

    await expect(repositoryFor().addRoadmap(newRoadmap())).resolves.toEqual({
      status: "short-name-taken",
    })
  })

  it.each([[["familyId"]], [["categoryId"]], [["familyId", "categoryId"]]])(
    "is choice-not-listed for the fields the API names: %j",
    async (fields) => {
      answerAdd(() =>
        refusal("roadmap.choice_not_listed", { fields, items: [] }),
      )

      await expect(repositoryFor().addRoadmap(newRoadmap())).resolves.toEqual({
        status: "choice-not-listed",
        fields,
      })
    },
  )

  it.each([
    ["no fields", { items: [] }],
    ["no field named", { fields: [], items: [] }],
    ["a field it can't name", { fields: ["familyId", "colour"], items: [] }],
    ["fields that are no list", { fields: "familyId", items: [] }],
    ["no items", { fields: ["familyId"] }],
    [
      "an item, which a new roadmap has none of",
      {
        fields: ["familyId"],
        items: [
          {
            itemId: "01950000-0000-7000-8000-0000000000b1",
            tagIds: ["01950000-0000-7000-8000-0000000000c1"],
            organisationIds: [],
          },
        ],
      },
    ],
  ])(
    "rejects a choice-not-listed refusal with %s as outside the contract",
    async (_name, params) => {
      answerAdd(() => refusal("roadmap.choice_not_listed", params))

      const error: unknown = await repositoryFor()
        .addRoadmap(newRoadmap())
        .catch((reason: unknown) => reason)

      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({
        kind: "invalid-response",
        retryable: false,
      })
    },
  )

  it.each([
    [
      "a server failure",
      () => envelope(500, "server.internal_error"),
      { kind: "unknown", status: 500 },
    ],
    [
      "an answer outside the contract",
      () => HttpResponse.json({ slug: "x" }, { status: 201 }),
      { kind: "invalid-response", retryable: false },
    ],
  ])("rejects %s, sending it once", async (_name, answer, expected) => {
    const sent = answerAdd(answer)

    const error: unknown = await repositoryFor()
      .addRoadmap(newRoadmap())
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject(expected)
    expect(sent).toHaveLength(1)
  })

  it("throws for input checkNewRoadmapInput refuses, sending nothing", async () => {
    const sent = answerAdd(() => HttpResponse.json({}, { status: 201 }))

    const error: unknown = await repositoryFor()
      .addRoadmap(newRoadmap({ title: " " }))
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })

  it("rejects with the abort reason once cancelled before it is sent, sending nothing", async () => {
    const sent = answerAdd(() => HttpResponse.json({}, { status: 201 }))
    const reason = new DOMException("Cancelled", "AbortError")

    await expect(
      repositoryFor().addRoadmap(newRoadmap(), {
        signal: AbortSignal.abort(reason),
      }),
    ).rejects.toBe(reason)
    expect(sent).toEqual([])
  })

  it("waits for the write's answer once it is sent, however it is cancelled", async () => {
    const controller = new AbortController()
    answerAdd((each) => {
      // Cancelled while the write is on its way.
      controller.abort()
      return HttpResponse.json(created(each), { status: 201 })
    })

    const outcome = await repositoryFor().addRoadmap(newRoadmap(), {
      signal: controller.signal,
    })

    expect(outcome.status).toBe("added")
  })
})

describe("ApiRoadmapRepository.addRoadmap, once its answer is lost (STY-129 S1, STY-040 S7)", () => {
  /** Loses the add's answer, then lists `listed(sent)` when the roadmaps are read again. */
  function loseAnswer(listed: (sent: Sent) => Response): {
    sent: Sent[]
    reads: Request[]
  } {
    const sent = answerAdd(() => HttpResponse.error())
    const reads = answerGet("/api/v1/tenants/dhcw/roadmaps", () => {
      const [each] = sent
      return each ? listed(each) : HttpResponse.error()
    })
    return { sent, reads }
  }

  it("is added, as listed, when the roadmaps read again hold its id", async () => {
    const { sent, reads } = loseAnswer((each) =>
      HttpResponse.json({ roadmaps: [response, created(each)] }),
    )

    const outcome = await repositoryFor().addRoadmap(newRoadmap())

    expect(outcome).toEqual({
      status: "added",
      roadmap: expect.objectContaining({
        id: "community-nursing",
        itemsLocation: sent[0]?.body.id,
      }) as unknown,
    })
    // Read once, never sent again.
    expect(reads).toHaveLength(1)
    expect(sent).toHaveLength(1)
  })

  it("is short-name-taken when another's roadmap now has its address", async () => {
    const { sent } = loseAnswer((each) =>
      HttpResponse.json({
        roadmaps: [
          created(each, { id: "0193a1b2-0000-7000-8000-0000000000ff" }),
        ],
      }),
    )

    await expect(repositoryFor().addRoadmap(newRoadmap())).resolves.toEqual({
      status: "short-name-taken",
    })
    expect(sent).toHaveLength(1)
  })

  it("rejects as the write did when neither it nor its address is listed", async () => {
    const { sent } = loseAnswer(() =>
      HttpResponse.json({ roadmaps: [response] }),
    )

    const error: unknown = await repositoryFor()
      .addRoadmap(newRoadmap())
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ kind: "network", retryable: true })
    expect(sent).toHaveLength(1)
  })

  it("is unconfirmed when the roadmaps can't be read again", async () => {
    const { sent } = loseAnswer(() => envelope(503, "service.unavailable"))

    await expect(repositoryFor().addRoadmap(newRoadmap())).resolves.toEqual({
      status: "unconfirmed",
    })
    expect(sent).toHaveLength(1)
  })
})

const SINGLE_RECORD_ID = FAMILIES[0]?.id ?? expect.fail("no family")
/** Single Record, as the domain has it: the base of each change. */
const SINGLE_RECORD: Family = {
  id: SINGLE_RECORD_ID,
  name: { en: "Single Record", cy: "Cofnod Sengl" },
  colour: "#12a3c9",
}
const FAMILY_PATH = `/api/v1/tenants/dhcw/families/${SINGLE_RECORD_ID}`

/**
 * Answers the tenant's family write, `POST /families` or `PATCH /families/{id}`, with
 * `answer`, given what was sent, recording each request's headers and JSON body.
 */
function answerFamilyWrite(
  method: "post" | "patch",
  answer: (sent: Sent) => Response | Promise<Response>,
  path = method === "post" ? "/api/v1/tenants/dhcw/families" : FAMILY_PATH,
): Sent[] {
  const sent: Sent[] = []
  server.use(
    http[method](path, async ({ request }) => {
      const each = {
        body: (await request.json()) as Record<string, unknown>,
        headers: request.headers,
      }
      sent.push(each)
      return answer(each)
    }),
  )
  return sent
}

const newFamily = { name: "  Shared Care ", colour: " #00796B" }

/** The family the API answers an addition with: what was sent. */
function addedFamily({ body }: Sent) {
  return {
    id: body.id as string,
    name: { en: "Shared Care", cy: null },
    colour: "#00796b",
  }
}

function changeOf(
  changes: FamilyEdit["changes"],
  family: Family = SINGLE_RECORD,
): FamilyEdit {
  return { family, changes, members: ["producta"] }
}

describe("ApiRoadmapRepository.addFamily (STY-134 S1)", () => {
  it("POSTs the checked input in English alone under a new UUIDv7 id and idempotency key, as the signed-in person", async () => {
    const sent = answerFamilyWrite("post", (each) =>
      HttpResponse.json(addedFamily(each), { status: 201 }),
    )
    const repository = repositoryFor()

    await repository.addFamily(newFamily)
    await repository.addFamily(newFamily)

    const [first, second] = sent
    expect(first?.body).toEqual({
      id: expect.stringMatching(UUID7) as unknown,
      name: { en: "Shared Care", cy: null },
      colour: "#00796b",
    })
    expect(first?.headers.get("Idempotency-Key")).toMatch(UUID)
    expect(first?.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
    expect(second?.body.id).not.toBe(first?.body.id)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first?.headers.get("Idempotency-Key"),
    )
  })

  it("is saved, as the API answers it", async () => {
    answerFamilyWrite("post", (each) =>
      HttpResponse.json(addedFamily(each), { status: 201 }),
    )

    await expect(repositoryFor().addFamily(newFamily)).resolves.toEqual({
      status: "saved",
      family: {
        id: expect.stringMatching(UUID7) as unknown,
        name: { en: "Shared Care", cy: "" },
        colour: "#00796b",
      },
    })
  })

  it("is name-taken when the API finds the name in use", async () => {
    answerFamilyWrite("post", () => refusal("family.name_taken"))

    await expect(repositoryFor().addFamily(newFamily)).resolves.toEqual({
      status: "name-taken",
    })
  })

  it.each([
    [
      "a server failure",
      () => envelope(500, "server.internal_error"),
      { kind: "unknown", status: 500 },
    ],
    [
      "an answer outside the contract",
      () => HttpResponse.json({ name: "x" }, { status: 201 }),
      { kind: "invalid-response", retryable: false },
    ],
    [
      "a family whose colour is not #rrggbb",
      (each: Sent) =>
        HttpResponse.json(
          { ...addedFamily(each), colour: "teal" },
          { status: 201 },
        ),
      { kind: "invalid-response", retryable: false },
    ],
  ])("rejects %s, sending it once", async (_name, answer, expected) => {
    const sent = answerFamilyWrite("post", answer)

    const error: unknown = await repositoryFor()
      .addFamily(newFamily)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject(expected)
    expect(sent).toHaveLength(1)
  })

  it("throws for input checkFamilyInput refuses, sending nothing", async () => {
    const sent = answerFamilyWrite("post", () => HttpResponse.json({}))

    const error: unknown = await repositoryFor()
      .addFamily({ name: " ", colour: "#00796b" })
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })
})

describe("ApiRoadmapRepository.changeFamily (STY-134 S1)", () => {
  it.each([
    [
      "its name",
      { name: "Shared Care" },
      { nameEn: { base: "Single Record", value: "Shared Care" } },
    ],
    [
      "its colour",
      { colour: "#00796b" },
      { colour: { base: "#12a3c9", value: "#00796b" } },
    ],
    [
      "both",
      { name: "Shared Care", colour: "#00796b" },
      {
        nameEn: { base: "Single Record", value: "Shared Care" },
        colour: { base: "#12a3c9", value: "#00796b" },
      },
    ],
  ])(
    "PATCHes only %s changed, from its base, under a new idempotency key, as the signed-in person",
    async (_name, changes, body) => {
      const sent = answerFamilyWrite("patch", () =>
        HttpResponse.json(FAMILIES[0]),
      )
      const repository = repositoryFor()

      await repository.changeFamily(changeOf(changes))
      await repository.changeFamily(changeOf(changes))

      const [first, second] = sent
      expect(first?.body).toEqual(body)
      expect(first?.headers.get("Idempotency-Key")).toMatch(UUID)
      expect(first?.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
      expect(second?.headers.get("Idempotency-Key")).not.toBe(
        first?.headers.get("Idempotency-Key"),
      )
    },
  )

  it("sends the fields changed as the API keeps them: trimmed, the colour lower case", async () => {
    const sent = answerFamilyWrite("patch", () =>
      HttpResponse.json(FAMILIES[0]),
    )

    await repositoryFor().changeFamily(
      changeOf({ name: "  Shared Care ", colour: " #00796B" }),
    )

    expect(sent[0]?.body).toEqual({
      nameEn: { base: "Single Record", value: "Shared Care" },
      colour: { base: "#12a3c9", value: "#00796b" },
    })
  })

  it("names its family as one encoded path segment", async () => {
    const sent = answerFamilyWrite(
      "patch",
      () => HttpResponse.json(FAMILIES[0]),
      "/api/v1/tenants/dhcw/families/a%20b",
    )

    await repositoryFor().changeFamily(
      changeOf({ colour: "#00796b" }, { ...SINGLE_RECORD, id: "a b" }),
    )

    expect(sent).toHaveLength(1)
  })

  it("is saved, as the API answers it, whatever roadmaps the confirmation named", async () => {
    answerFamilyWrite("patch", () =>
      HttpResponse.json({
        ...FAMILIES[0],
        name: { en: "Shared Care", cy: "Cofnod Sengl" },
      }),
    )

    await expect(
      repositoryFor().changeFamily({
        ...changeOf({ name: "Shared Care" }),
        members: ["a-roadmap-that-left"],
      }),
    ).resolves.toEqual({
      status: "saved",
      family: {
        ...SINGLE_RECORD,
        name: { en: "Shared Care", cy: "Cofnod Sengl" },
      },
    })
  })

  it.each([
    [
      "family-not-found when the family is not listed",
      () => envelope(404, "request.not_found"),
      { status: "family-not-found" },
    ],
    [
      "name-taken when the API finds the name in use",
      () => refusal("family.name_taken"),
      { status: "name-taken" },
    ],
    [
      "refused with each field the API finds changed since its base",
      () =>
        refusal("family.conflict", {
          conflicts: [
            { field: "nameEn", current: "Care Record" },
            { field: "colour", current: "#000000" },
          ],
        }),
      {
        status: "refused",
        conflicts: [
          {
            field: "name",
            base: "Single Record",
            pending: "Shared Care",
            current: "Care Record",
          },
          {
            field: "colour",
            base: "#12a3c9",
            pending: "#00796b",
            current: "#000000",
          },
        ],
      },
    ],
  ])("is %s", async (_name, answer, outcome) => {
    answerFamilyWrite("patch", answer)

    await expect(
      repositoryFor().changeFamily(
        changeOf({ name: "Shared Care", colour: "#00796b" }),
      ),
    ).resolves.toEqual(outcome)
  })

  it.each([
    ["no conflicts", {}],
    ["no conflict named", { conflicts: [] }],
    [
      "a field it can't name",
      { conflicts: [{ field: "nameCy", current: "x" }] },
    ],
    ["no current value", { conflicts: [{ field: "colour" }] }],
    ["a field not changed", { conflicts: [{ field: "nameEn", current: "x" }] }],
    ["conflicts that are no list", { conflicts: "colour" }],
  ])(
    "rejects a conflict refusal with %s as outside the contract",
    async (_name, params) => {
      answerFamilyWrite("patch", () => refusal("family.conflict", params))

      const error: unknown = await repositoryFor()
        .changeFamily(changeOf({ colour: "#00796b" }))
        .catch((reason: unknown) => reason)

      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({
        kind: "invalid-response",
        retryable: false,
      })
    },
  )

  it.each([
    [
      "a server failure",
      () => envelope(500, "server.internal_error"),
      { kind: "unknown", status: 500 },
    ],
    [
      "an answer outside the contract",
      () => HttpResponse.json({ name: "x" }),
      { kind: "invalid-response", retryable: false },
    ],
  ])("rejects %s, sending it once", async (_name, answer, expected) => {
    const sent = answerFamilyWrite("patch", answer)

    const error: unknown = await repositoryFor()
      .changeFamily(changeOf({ colour: "#00796b" }))
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject(expected)
    expect(sent).toHaveLength(1)
  })

  it.each([
    ["nothing changed", {}],
    ["a change checkFamilyInput refuses", { colour: "teal" }],
  ])("throws for %s, sending nothing", async (_name, changes) => {
    const sent = answerFamilyWrite("patch", () => HttpResponse.json({}))

    const error: unknown = await repositoryFor()
      .changeFamily(changeOf(changes))
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })
})

/** Each family write, with input it accepts and the method that sends it. */
const FAMILY_WRITES = [
  [
    "addFamily",
    "post",
    (repository: RoadmapRepository, options?: RepositoryReadOptions) =>
      repository.addFamily(newFamily, options),
    (each: Sent) => HttpResponse.json(addedFamily(each), { status: 201 }),
  ],
  [
    "changeFamily",
    "patch",
    (repository: RoadmapRepository, options?: RepositoryReadOptions) =>
      repository.changeFamily(changeOf({ colour: "#00796b" }), options),
    () => HttpResponse.json(FAMILIES[0]),
  ],
] as const

describe("ApiRoadmapRepository's family writes, cancelled (STY-134 S1)", () => {
  it.each(FAMILY_WRITES)(
    "%s rejects with the abort reason once cancelled before it is sent, sending nothing",
    async (_name, method, write) => {
      const sent = answerFamilyWrite(method, () => HttpResponse.json({}))
      const reason = new DOMException("Cancelled", "AbortError")

      await expect(
        write(repositoryFor(), { signal: AbortSignal.abort(reason) }),
      ).rejects.toBe(reason)
      expect(sent).toEqual([])
    },
  )

  it.each(FAMILY_WRITES)(
    "%s waits for the write's answer once it is sent, however it is cancelled",
    async (_name, method, write, answer) => {
      const controller = new AbortController()
      answerFamilyWrite(method, (each) => {
        // Cancelled while the write is on its way.
        controller.abort()
        return answer(each)
      })

      const outcome = await write(repositoryFor(), {
        signal: controller.signal,
      })

      expect(outcome.status).toBe("saved")
    },
  )
})

describe("ApiRoadmapRepository's family writes, once their answer is lost (STY-134 S2, D4)", () => {
  /**
   * Loses the write's answer, then lists `listed(sent)` when the families are read
   * again.
   */
  function loseAnswer(
    method: "post" | "patch",
    listed: (sent: Sent | undefined) => Response,
  ) {
    const sent = answerFamilyWrite(method, () => HttpResponse.error())
    const reads = answerGet("/api/v1/tenants/dhcw/families", () =>
      listed(sent[0]),
    )
    return { sent, reads }
  }

  it("adds: saved, as listed, when the families read again hold its id, read once and never sent again", async () => {
    const { sent, reads } = loseAnswer("post", (each) =>
      HttpResponse.json({
        families: each ? [...FAMILIES, addedFamily(each)] : FAMILIES,
      }),
    )

    const outcome = await repositoryFor().addFamily(newFamily)

    expect(outcome).toEqual({
      status: "saved",
      family: {
        id: sent[0]?.body.id,
        name: { en: "Shared Care", cy: "" },
        colour: "#00796b",
      },
    })
    expect(reads).toHaveLength(1)
    expect(sent).toHaveLength(1)
  })

  it("changes: saved, as listed, when the families read again hold the change, read once and never sent again", async () => {
    const changed = { ...FAMILIES[0], colour: "#00796b" }
    const { sent, reads } = loseAnswer("patch", () =>
      HttpResponse.json({ families: [changed, FAMILIES[1]] }),
    )

    await expect(
      repositoryFor().changeFamily(changeOf({ colour: "#00796b" })),
    ).resolves.toEqual({
      status: "saved",
      family: { ...SINGLE_RECORD, colour: "#00796b" },
    })
    expect(reads).toHaveLength(1)
    expect(sent).toHaveLength(1)
  })

  it("adds: name-taken when another family has its name", async () => {
    const { sent } = loseAnswer("post", () =>
      HttpResponse.json({ families: FAMILIES }),
    )

    await expect(
      repositoryFor().addFamily({ name: "single record", colour: "#00796b" }),
    ).resolves.toEqual({ status: "name-taken" })
    expect(sent).toHaveLength(1)
  })

  it.each(FAMILY_WRITES)(
    "%s rejects as the write did when the families read again don't settle it",
    async (_name, method, write) => {
      const { sent } = loseAnswer(method, () =>
        HttpResponse.json({ families: FAMILIES }),
      )

      const error: unknown = await write(repositoryFor()).catch(
        (reason: unknown) => reason,
      )

      expect(error).toMatchObject({ kind: "network", retryable: true })
      expect(sent).toHaveLength(1)
    },
  )

  it.each(FAMILY_WRITES)(
    "%s is unconfirmed when the families can't be read again",
    async (_name, method, write) => {
      const { sent } = loseAnswer(method, () =>
        envelope(503, "service.unavailable"),
      )

      await expect(write(repositoryFor())).resolves.toEqual({
        status: "unconfirmed",
      })
      expect(sent).toHaveLength(1)
    },
  )
})

const ITEMS_PATH = "/api/v1/tenants/:tenantSlug/roadmaps/:roadmapId/items"
const ORGANISATION_A = "5b0f1c2a-1d2e-4f30-8a41-000000000031"
const ORGANISATION_B = "5b0f1c2a-1d2e-4f30-8a41-000000000032"

/** Items as the API lists them, in its order: out of page order, so none is re-sorted. */
const WEARABLES = createTestRoadmapItemResponse({
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000102",
  placement: "later",
  title: { en: "Share data from wearable devices", cy: null },
})
const BOOKING = createTestRoadmapItemResponse({
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000101",
  placement: "now",
  title: { en: "Book GP appointments", cy: "Trefnu apwyntiadau meddyg teulu" },
  description: {
    en: "See and book the appointments\nyour practice offers.",
    cy: "Gweld a threfnu apwyntiadau.",
  },
  expectedOutcome: { en: "Fewer phone calls.", cy: null },
  phase: { en: "Beta", cy: "Beta" },
  // Its Welsh outline is its own: shorter, and nested otherwise.
  details: {
    en: "Choose a time\n- See free appointments\n-- Morning and evening slots\nReminders",
    cy: "Dewiswch amser\n- Gweld apwyntiadau rhydd",
  },
  tags: [
    {
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000201",
      name: { en: "Accessibility", cy: "Hygyrchedd" },
    },
    {
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000202",
      name: { en: "Data sharing", cy: null },
    },
  ],
  organisationIds: [ORGANISATION_B, ORGANISATION_A],
})
const PROXY = createTestRoadmapItemResponse({
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000103",
  placement: "next",
  title: { en: "Proxy access for carers", cy: "Mynediad dirprwy i ofalwyr" },
  details: { en: "Consent recorded\n- Reviewed every year", cy: null },
})

/** Each item above, as the domain's, in the same order. */
const MAPPED: RoadmapItem[] = [
  {
    id: WEARABLES.id,
    title: { en: "Share data from wearable devices", cy: "" },
    placement: "later",
    writtenHorizon: null,
    description: null,
    expectedOutcome: null,
    phase: null,
    tags: [],
    hasWelshTags: false,
    organisationIds: [],
    unknownOrganisationCodes: [],
    details: { en: [], cy: [] },
    hasWelshDetails: false,
    writtenWelshDetails: null,
  },
  {
    id: BOOKING.id,
    title: {
      en: "Book GP appointments",
      cy: "Trefnu apwyntiadau meddyg teulu",
    },
    placement: "now",
    writtenHorizon: null,
    description: {
      en: "See and book the appointments\nyour practice offers.",
      cy: "Gweld a threfnu apwyntiadau.",
    },
    expectedOutcome: { en: "Fewer phone calls.", cy: "" },
    phase: { en: "Beta", cy: "Beta" },
    // Each tag keeps the API's UUID, which a save names it by (STY-155 S1).
    tags: [
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000201",
        en: "Accessibility",
        cy: "Hygyrchedd",
      },
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000202",
        en: "Data sharing",
        cy: "",
      },
    ],
    hasWelshTags: false,
    organisationIds: [ORGANISATION_B, ORGANISATION_A],
    unknownOrganisationCodes: [],
    details: {
      en: [
        { text: "Choose a time", level: 0 },
        { text: "See free appointments", level: 1 },
        { text: "Morning and evening slots", level: 2 },
        { text: "Reminders", level: 0 },
      ],
      cy: [
        { text: "Dewiswch amser", level: 0 },
        { text: "Gweld apwyntiadau rhydd", level: 1 },
      ],
    },
    hasWelshDetails: false,
    writtenWelshDetails: null,
  },
  {
    id: PROXY.id,
    title: { en: "Proxy access for carers", cy: "Mynediad dirprwy i ofalwyr" },
    placement: "next",
    writtenHorizon: null,
    description: null,
    expectedOutcome: null,
    phase: null,
    tags: [],
    hasWelshTags: false,
    organisationIds: [],
    unknownOrganisationCodes: [],
    details: {
      en: [
        { text: "Consent recorded", level: 0 },
        { text: "Reviewed every year", level: 1 },
      ],
      cy: [],
    },
    hasWelshDetails: false,
    writtenWelshDetails: null,
  },
]

/**
 * Serves the tenant's roadmaps, `response` alone unless `roadmaps` says otherwise, and
 * the items of any roadmap as `answer` gives them, recording each request.
 */
function serveItems(
  answer: () => Response | Promise<Response> = () =>
    HttpResponse.json({ items: [WEARABLES, BOOKING, PROXY], revision: 7 }),
  roadmaps: readonly RoadmapResponse[] = [response],
) {
  return {
    roadmapReads: answerGet("/api/v1/tenants/:tenantSlug/roadmaps", () =>
      HttpResponse.json({ roadmaps }),
    ),
    itemReads: answerGet(ITEMS_PATH, answer),
  }
}

function pathsOf(requests: readonly Request[]): string[] {
  return requests.map(({ url }) => new URL(url).pathname)
}

describe("ApiRoadmapRepository.listRoadmapItems (STY-138 S2)", () => {
  it("reads a roadmap's items by its UUID, found by one read of the roadmaps, mapped to the domain's in the API's order", async () => {
    const { roadmapReads, itemReads } = serveItems()

    const items = await repositoryFor().listRoadmapItems("nhs-wales-app")

    expect(items).toStrictEqual(MAPPED)
    expect(pathsOf(roadmapReads)).toEqual(["/api/v1/tenants/dhcw/roadmaps"])
    expect(pathsOf(itemReads)).toEqual([
      `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_ID}/items`,
    ])
  })

  it("finds a roadmap it listed by its UUID, reading the roadmaps no more", async () => {
    const { roadmapReads, itemReads } = serveItems()
    const repository = repositoryFor()

    await repository.listRoadmaps()
    await repository.listRoadmapItems("nhs-wales-app")
    await repository.listRoadmapItems("nhs-wales-app")

    expect(roadmapReads).toHaveLength(1)
    expect(itemReads).toHaveLength(2)
  })

  it("finds a roadmap it added by its UUID, reading no roadmaps", async () => {
    answerAdd((each) => HttpResponse.json(created(each), { status: 201 }))
    const { roadmapReads, itemReads } = serveItems(() =>
      HttpResponse.json({ items: [], revision: 1 }),
    )
    const repository = repositoryFor()

    const outcome = await repository.addRoadmap(newRoadmap())
    if (outcome.status !== "added") expect.fail(`not added: ${outcome.status}`)
    const items = await repository.listRoadmapItems("community-nursing")

    expect(items).toEqual([])
    expect(roadmapReads).toHaveLength(0)
    expect(pathsOf(itemReads)).toEqual([
      `/api/v1/tenants/dhcw/roadmaps/${outcome.roadmap.itemsLocation}/items`,
    ])
  })

  it("keeps each tenant's roadmaps apart: another tenant's repository finds its own", async () => {
    const { roadmapReads, itemReads } = serveItems()
    await repositoryFor().listRoadmaps()

    await repositoryFor("cwm-aur").listRoadmapItems("nhs-wales-app")

    expect(pathsOf(roadmapReads)).toEqual([
      "/api/v1/tenants/dhcw/roadmaps",
      "/api/v1/tenants/cwm-aur/roadmaps",
    ])
    expect(pathsOf(itemReads)).toEqual([
      `/api/v1/tenants/cwm-aur/roadmaps/${ROADMAP_ID}/items`,
    ])
  })

  it("is not found, reading no items, for a roadmap it listed that the tenant's list no longer holds: retired since", async () => {
    let roadmaps = [response]
    const roadmapReads = answerGet("/api/v1/tenants/dhcw/roadmaps", () =>
      HttpResponse.json({ roadmaps }),
    )
    const itemReads = answerGet(ITEMS_PATH, () =>
      HttpResponse.json({ items: [], revision: 1 }),
    )
    const repository = repositoryFor()
    await repository.listRoadmaps()
    roadmaps = []
    await repository.listRoadmaps()

    await expect(
      repository.listRoadmapItems("nhs-wales-app"),
    ).rejects.toMatchObject({ kind: "not-found", retryable: false })
    expect(roadmapReads).toHaveLength(3)
    expect(itemReads).toEqual([])
  })

  it("is not found, reading no items, for a roadmap the tenant doesn't list: unknown or retired", async () => {
    const { roadmapReads, itemReads } = serveItems()

    const error: unknown = await repositoryFor()
      .listRoadmapItems("welsh-patient-administration")
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "not-found", retryable: false })
    expect(roadmapReads).toHaveLength(1)
    expect(itemReads).toEqual([])
  })

  it("asserts no person, and names its tenant as one encoded path segment", async () => {
    const { itemReads } = serveItems()

    await repositoryFor("a b%2F").listRoadmapItems("nhs-wales-app")

    const [read = expect.fail("no items read")] = itemReads
    expect(new URL(read.url).pathname).toBe(
      `/api/v1/tenants/a%20b%252F/roadmaps/${ROADMAP_ID}/items`,
    )
    expect(read.headers.get("X-Roadmaps-Person-Id")).toBeNull()
  })

  it("keeps the revision the items were read at, from their own read, for each roadmap", async () => {
    let revision = 7
    serveItems(() => HttpResponse.json({ items: [], revision }))
    const itemsRevisions = createRoadmapItemsRevisionStore()
    const repository = repositoryFor("dhcw", itemsRevisions)
    expect(itemsRevisions.get(ROADMAP_ID)).toBeUndefined()

    await repository.listRoadmapItems("nhs-wales-app")
    expect(itemsRevisions.get(ROADMAP_ID)).toBe(7)
    expect(response.revision).not.toBe(7)

    revision = 8
    await repository.listRoadmapItems("nhs-wales-app")
    expect(itemsRevisions.get(ROADMAP_ID)).toBe(8)
    const UNREAD_ROADMAP_ID = "0190f1c2-0000-7000-8000-0000000000ff"
    expect(itemsRevisions.get(UNREAD_ROADMAP_ID)).toBeUndefined()
  })

  it("rejects an item in a placement the editor doesn't know, outside its contract, keeping no revision", async () => {
    serveItems(() =>
      HttpResponse.json({
        items: [createTestRoadmapItemResponse({ placement: "someday" })],
        revision: 1,
      }),
    )
    const itemsRevisions = createRoadmapItemsRevisionStore()
    const repository = repositoryFor("dhcw", itemsRevisions)

    const error: unknown = await repository
      .listRoadmapItems("nhs-wales-app")
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "invalid-response", retryable: false })
    expect(itemsRevisions.get(ROADMAP_ID)).toBeUndefined()
  })

  it("rejects as the roadmaps' read does when it can't find the roadmap, reading no items", async () => {
    const { itemReads } = serveItems()
    answerRoadmaps(() => envelope(403, "authz.forbidden"))

    await expect(
      repositoryFor().listRoadmapItems("nhs-wales-app"),
    ).rejects.toMatchObject({ kind: "forbidden" })
    expect(itemReads).toEqual([])
  })

  it.each([
    ["finding the roadmap", "/api/v1/tenants/dhcw/roadmaps", false],
    ["reading its items, the roadmap found", ITEMS_PATH, true],
  ])(
    "rejects with the abort reason once cancelled while %s",
    async (_name, held, listedFirst) => {
      serveItems()
      const repository = repositoryFor()
      if (listedFirst) await repository.listRoadmaps()
      let arrived: () => void = () => undefined
      const sent = new Promise<void>((resolve) => {
        arrived = resolve
      })
      answerGet(held, async () => {
        arrived()
        await delay("infinite")
        return HttpResponse.json({})
      })
      const controller = new AbortController()
      const reason = new DOMException("Cancelled", "AbortError")

      const listing = repository.listRoadmapItems("nhs-wales-app", {
        signal: controller.signal,
      })
      await sent
      controller.abort(reason)

      await expect(listing).rejects.toBe(reason)
    },
  )
})

describe("ApiRoadmapRepository.matchRoadmapToLists (STY-138 S3)", () => {
  /** Records every call to the API, so a test sees that nothing was written. */
  function recordCalls(): string[] {
    const calls: string[] = []
    server.use(
      http.all("/api/v1/*", ({ request }) => {
        calls.push(`${request.method} ${new URL(request.url).pathname}`)
      }),
    )
    return calls
  }

  it("is changed, as the roadmaps read again once list it now, writing nothing", async () => {
    answerRoadmaps(() => HttpResponse.json({ roadmaps: [response] }))
    const repository = repositoryFor()
    const [loaded = expect.fail("no roadmap")] = await repository.listRoadmaps()
    answerRoadmaps(() =>
      HttpResponse.json({
        roadmaps: [
          createTestRoadmapResponse({ family: null, statusLabel: null }),
        ],
      }),
    )
    const calls = recordCalls()

    const outcome = await repository.matchRoadmapToLists(loaded)

    expect(outcome).toEqual({
      status: "changed",
      roadmap: {
        ...loaded,
        family: null,
        familyId: null,
        colour: null,
        copied: { ...loaded.copied, family: null, colour: null },
        statusLabel: null,
      },
    })
    expect(calls).toEqual(["GET /api/v1/tenants/dhcw/roadmaps"])
  })

  it("is roadmap-not-found when the roadmaps read again no longer list it", async () => {
    answerRoadmaps(() => HttpResponse.json({ roadmaps: [] }))
    const calls = recordCalls()

    const outcome = await repositoryFor().matchRoadmapToLists(roadmap)

    expect(outcome).toEqual({ status: "roadmap-not-found" })
    expect(calls).toEqual(["GET /api/v1/tenants/dhcw/roadmaps"])
  })

  it("rejects as the roadmaps' read does", async () => {
    answerRoadmaps(() => envelope(403, "authz.forbidden"))

    const error: unknown = await repositoryFor()
      .matchRoadmapToLists(roadmap)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "forbidden", retryable: false })
  })

  it("rejects with the abort reason once cancelled", async () => {
    answerRoadmaps(async () => {
      await delay("infinite")
      return HttpResponse.json({ roadmaps: [] })
    })
    const controller = new AbortController()
    const reason = new DOMException("Cancelled", "AbortError")

    const matching = repositoryFor().matchRoadmapToLists(roadmap, {
      signal: controller.signal,
    })
    controller.abort(reason)

    await expect(matching).rejects.toBe(reason)
  })
})

const LATEST_SNAPSHOT_ID = response.latestSnapshot.id
const OLDER_SNAPSHOT_ID = "5b0f1c2a-1d2e-4f30-8a41-000000000005"
const OTHER_SNAPSHOT_ID = "5b0f1c2a-1d2e-4f30-8a41-000000000006"

/** The roadmap as its page loaded it: known by its slug, with its UUID and draftStatus. */
const LOADED: Roadmap = {
  ...createTestRoadmap("nhs-wales-app", "NHS Wales App"),
  itemsLocation: ROADMAP_ID,
  published: false,
  draftStatus: {
    latestSnapshotId: LATEST_SNAPSHOT_ID,
    publication: null,
    hasUnpublishedChanges: false,
  },
}

interface SentState {
  readonly path: string
  readonly headers: Headers
  readonly body: string
}

/**
 * Answers the roadmap's `POST /publish` and `/unpublish` with `answer`, recording each
 * request's path, headers and raw body.
 */
function answerStateWrite(
  answer: (sent: SentState) => Response | Promise<Response>,
): SentState[] {
  const sent: SentState[] = []
  server.use(
    http.post(
      "/api/v1/tenants/dhcw/roadmaps/:roadmapId/:action",
      async ({ request }) => {
        const each = {
          path: new URL(request.url).pathname,
          headers: request.headers,
          body: await request.text(),
        }
        sent.push(each)
        return answer(each)
      },
    ),
  )
  return sent
}

/** The roadmap as the API answers a state write with: in the state asked. */
function stateAnswer({ path }: SentState): Response {
  return HttpResponse.json(
    createTestRoadmapResponse(
      path.endsWith("/publish") ? {} : { publication: null },
    ),
  )
}

const STATE_WRITES: readonly (readonly [
  string,
  PublishedStateChange,
  "publish" | "unpublish",
])[] = [
  ["publishes", { published: true }, "publish"],
  ["unpublishes", { published: false }, "unpublish"],
]

describe("ApiRoadmapRepository.setRoadmapPublished, its state alone (STY-142 S1, STY-185 D9, STY-227 S1)", () => {
  it("publishes by a JSON POST naming loaded.draftStatus without any prior listRoadmaps or private snapshot cache", async () => {
    const repository = repositoryFor()
    const sent = answerStateWrite(stateAnswer)

    await expect(
      repository.setRoadmapPublished(LOADED, { published: true }),
    ).resolves.toEqual({ status: "set" })
    await repository.setRoadmapPublished(LOADED, { published: true })

    const [first = expect.fail("nothing sent"), second] = sent
    expect(first.path).toBe(
      `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_ID}/publish`,
    )
    expect(JSON.parse(first.body)).toEqual({
      snapshotId: LATEST_SNAPSHOT_ID,
      expectedPublishedSnapshotId: null,
    })
    expect(first.headers.get("Content-Type")).toBe("application/json")
    expect(first.headers.get("Idempotency-Key")).toMatch(UUID)
    expect(first.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first.headers.get("Idempotency-Key"),
    )
    // No hidden #snapshots cache: a second call with the same loaded Roadmap sends its own draftStatus.
    expect(JSON.parse(second?.body ?? "{}")).toEqual({
      snapshotId: LATEST_SNAPSHOT_ID,
      expectedPublishedSnapshotId: null,
    })
  })

  it("sends loaded.draftStatus.publication.snapshotId as expectedPublishedSnapshotId when republishing a newer draft", async () => {
    const repository = repositoryFor()
    const sent = answerStateWrite(stateAnswer)
    const draftAhead: Roadmap = {
      ...LOADED,
      published: true,
      draftStatus: {
        latestSnapshotId: LATEST_SNAPSHOT_ID,
        publication: {
          snapshotId: OLDER_SNAPSHOT_ID,
          publishedAt: "2024-12-01T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }

    await expect(
      repository.setRoadmapPublished(draftAhead, { published: true }),
    ).resolves.toEqual({ status: "set" })

    expect(JSON.parse(sent[0]?.body ?? "{}")).toEqual({
      snapshotId: LATEST_SNAPSHOT_ID,
      expectedPublishedSnapshotId: OLDER_SNAPSHOT_ID,
    })
  })

  it("unpublishes by a JSON POST with {}, under a new key, without needing draftStatus", async () => {
    const sent = answerStateWrite(stateAnswer)
    const repository = repositoryFor()
    const withoutStatus: Roadmap = {
      ...createTestRoadmap("nhs-wales-app", "NHS Wales App"),
      itemsLocation: ROADMAP_ID,
    }

    await expect(
      repository.setRoadmapPublished(withoutStatus, { published: false }),
    ).resolves.toEqual({ status: "set" })
    await repository.setRoadmapPublished(withoutStatus, { published: false })

    const [first = expect.fail("nothing sent"), second] = sent
    expect(first.path).toBe(
      `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_ID}/unpublish`,
    )
    expect(JSON.parse(first.body)).toEqual({})
    expect(first.headers.get("Content-Type")).toBe("application/json")
    expect(first.headers.get("Idempotency-Key")).toMatch(UUID)
    expect(first.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first.headers.get("Idempotency-Key"),
    )
  })

  it("maps draftStatus from addRoadmap so publishing a new roadmap needs no list read", async () => {
    const createdSnapshotId = "5b0f1c2a-1d2e-4f30-8a41-000000000090"
    answerAdd((each) =>
      HttpResponse.json(
        created(each, {
          latestSnapshot: { id: createdSnapshotId, revision: 1 },
          publication: null,
        }),
        { status: 201 },
      ),
    )
    const reads = answerRoadmaps(() => HttpResponse.json({ roadmaps: [] }))
    const sent = answerStateWrite((each) =>
      HttpResponse.json(
        createTestRoadmapResponse({
          id: each.path.split("/").at(-2) ?? ROADMAP_ID,
          latestSnapshot: { id: createdSnapshotId, revision: 1 },
          publication: {
            snapshotId: createdSnapshotId,
            revision: 1,
            publishedAt: "2026-12-18T09:00:00Z",
          },
        }),
      ),
    )
    const repository = repositoryFor()
    const added = await repository.addRoadmap(newRoadmap())
    if (added.status !== "added") expect.fail("expected added")
    expect(added.roadmap.draftStatus).toEqual({
      latestSnapshotId: createdSnapshotId,
      publication: null,
      hasUnpublishedChanges: false,
    })

    await expect(
      repository.setRoadmapPublished(added.roadmap, { published: true }),
    ).resolves.toEqual({ status: "set" })

    expect(reads).toEqual([])
    expect(JSON.parse(sent[0]?.body ?? "{}")).toEqual({
      snapshotId: createdSnapshotId,
      expectedPublishedSnapshotId: null,
    })
  })

  it("fails closed without reading roadmaps or consulting a private snapshot cache when loaded.draftStatus is absent (STY-227 S1)", async () => {
    answerRoadmaps(() => HttpResponse.json({ roadmaps: [response] }))
    const repository = repositoryFor()
    // Even after listRoadmaps(), there is no private #snapshots fallback for a Roadmap lacking draftStatus.
    await repository.listRoadmaps()
    const reads = answerRoadmaps(() =>
      HttpResponse.json({ roadmaps: [response] }),
    )
    const sent = answerStateWrite(stateAnswer)
    const withoutDraftStatus: Roadmap = {
      ...createTestRoadmap("nhs-wales-app", "NHS Wales App"),
      itemsLocation: ROADMAP_ID,
      published: false,
    }

    const error: unknown = await repository
      .setRoadmapPublished(withoutDraftStatus, { published: true })
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "unknown", retryable: false })
    expect(reads).toEqual([])
    expect(sent).toEqual([])
  })

  it("maps 409 roadmap.publication_conflict to changed with fresh draftStatus via one listRoadmaps read (STY-185 D9, STY-227 S1)", async () => {
    const repository = repositoryFor()
    const refreshedResponse = createTestRoadmapResponse({
      latestSnapshot: { id: OTHER_SNAPSHOT_ID, revision: 5 },
      publication: {
        snapshotId: OLDER_SNAPSHOT_ID,
        revision: 4,
        publishedAt: "2026-12-18T10:00:00Z",
      },
      hasUnpublishedChanges: true,
    })
    const reads = answerRoadmaps(() =>
      HttpResponse.json({ roadmaps: [refreshedResponse] }),
    )
    let calls = 0
    const sent = answerStateWrite(() => {
      calls += 1
      return calls === 1
        ? envelope(409, "roadmap.publication_conflict")
        : HttpResponse.json(
            createTestRoadmapResponse({
              latestSnapshot: { id: OTHER_SNAPSHOT_ID, revision: 5 },
              publication: {
                snapshotId: OTHER_SNAPSHOT_ID,
                revision: 5,
                publishedAt: "2026-12-18T10:01:00Z",
              },
            }),
          )
    })

    const outcome = await repository.setRoadmapPublished(LOADED, {
      published: true,
    })

    expect(outcome).toEqual({
      status: "changed",
      roadmap: expect.objectContaining({
        id: "nhs-wales-app",
        itemsLocation: ROADMAP_ID,
        published: true,
        draftStatus: {
          latestSnapshotId: OTHER_SNAPSHOT_ID,
          publication: {
            snapshotId: OLDER_SNAPSHOT_ID,
            publishedAt: "2026-12-18T10:00:00Z",
          },
          hasUnpublishedChanges: true,
        },
      }) as unknown,
    })
    expect(reads).toHaveLength(1)
    if (outcome.status !== "changed") expect.fail("expected changed")
    // A subsequent publish passes the refreshed Roadmap (carrying fresh draftStatus).
    await expect(
      repository.setRoadmapPublished(outcome.roadmap, { published: true }),
    ).resolves.toEqual({ status: "set" })
    expect(JSON.parse(sent[1]?.body ?? "{}")).toEqual({
      snapshotId: OTHER_SNAPSHOT_ID,
      expectedPublishedSnapshotId: OLDER_SNAPSHOT_ID,
    })
  })

  it("maps 409 roadmap.publication_conflict to roadmap-not-found when the refresh no longer lists it", async () => {
    const repository = repositoryFor()
    const reads = answerRoadmaps(() => HttpResponse.json({ roadmaps: [] }))
    answerStateWrite(() => envelope(409, "roadmap.publication_conflict"))

    await expect(
      repository.setRoadmapPublished(LOADED, { published: true }),
    ).resolves.toEqual({ status: "roadmap-not-found" })
    expect(reads).toHaveLength(1)
  })

  it("rejects as the refresh read does when listRoadmaps fails after 409 roadmap.publication_conflict", async () => {
    const repository = repositoryFor()
    answerRoadmaps(() => envelope(500, "server.internal_error"))
    answerStateWrite(() => envelope(409, "roadmap.publication_conflict"))

    const error: unknown = await repository
      .setRoadmapPublished(LOADED, { published: true })
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "unknown", status: 500 })
  })

  it.each(STATE_WRITES)(
    "%s: rejects with the abort reason once cancelled before it is sent, sending nothing",
    async (_name, change) => {
      const sent = answerStateWrite(stateAnswer)
      const reason = new DOMException("Cancelled", "AbortError")

      await expect(
        repositoryFor().setRoadmapPublished(LOADED, change, {
          signal: AbortSignal.abort(reason),
        }),
      ).rejects.toBe(reason)
      expect(sent).toEqual([])
    },
  )

  it("waits for the write's answer once it is sent, however it is cancelled", async () => {
    const repository = repositoryFor()
    const controller = new AbortController()
    answerStateWrite((each) => {
      // Cancelled while the write is on its way.
      controller.abort()
      return stateAnswer(each)
    })

    const outcome = await repository.setRoadmapPublished(
      LOADED,
      { published: true },
      { signal: controller.signal },
    )

    expect(outcome).toEqual({ status: "set" })
  })

  it.each(STATE_WRITES)(
    "%s: is roadmap-not-found when the API finds no roadmap it may write, unknown or retired",
    async (_name, change) => {
      const repository = repositoryFor()
      const sent = answerStateWrite(() => envelope(404, "request.not_found"))

      await expect(
        repository.setRoadmapPublished(LOADED, change),
      ).resolves.toEqual({ status: "roadmap-not-found" })
      expect(sent).toHaveLength(1)
    },
  )

  it.each([
    [
      "a refusal of the caller's right",
      () => envelope(403, "authz.forbidden"),
      { kind: "forbidden", status: 403, retryable: false },
    ],
    [
      "an unreadable snapshot refusal",
      () => envelope(409, "roadmap.snapshot_unreadable"),
      { kind: "unknown", status: 409, retryable: false },
    ],
    [
      "an answer outside the contract",
      () => HttpResponse.json({ published: true }),
      { kind: "invalid-response", retryable: false },
    ],
  ])("rejects %s, sending it once", async (_name, answer, expected) => {
    const repository = repositoryFor()
    const sent = answerStateWrite(answer)

    const error: unknown = await repository
      .setRoadmapPublished(LOADED, { published: true })
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject(expected)
    expect(sent).toHaveLength(1)
  })
})

describe("ApiRoadmapRepository.setRoadmapPublished, its state alone, once its answer is lost (STY-150 S2, D1, STY-185 D9)", () => {
  /** Loses the first write's answer, then answers the next with `replay`. */
  function loseFirstAnswer(replay: (sent: SentState) => Response) {
    let calls = 0
    const sent = answerStateWrite((each) => {
      calls += 1
      return calls === 1 ? HttpResponse.error() : replay(each)
    })
    const reads = answerRoadmaps(() =>
      HttpResponse.json({ roadmaps: [response] }),
    )
    return { sent, reads }
  }

  it.each(STATE_WRITES)(
    "%s: sends it once more under the same key and exact body, set by the replay's answer, reading nothing",
    async (_name, change, action) => {
      const repository = repositoryFor()
      const { sent, reads } = loseFirstAnswer(stateAnswer)

      await expect(
        repository.setRoadmapPublished(LOADED, change),
      ).resolves.toEqual({ status: "set" })

      const [first = expect.fail("nothing sent"), replay] = sent
      expect(sent).toHaveLength(2)
      expect(replay?.path).toBe(
        `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_ID}/${action}`,
      )
      expect(replay?.body).toBe(first.body)
      expect(JSON.parse(first.body)).toEqual(
        change.published
          ? {
              snapshotId: LATEST_SNAPSHOT_ID,
              expectedPublishedSnapshotId: null,
            }
          : {},
      )
      expect(replay?.headers.get("Idempotency-Key")).toBe(
        first.headers.get("Idempotency-Key"),
      )
      expect(reads).toEqual([])
    },
  )

  it.each(STATE_WRITES)(
    "%s: is unconfirmed when the replay answers the roadmap the other way, a co-lead having changed it since",
    async (_name, change) => {
      const repository = repositoryFor()
      const { sent, reads } = loseFirstAnswer(() =>
        HttpResponse.json(
          createTestRoadmapResponse(
            change.published ? { publication: null } : {},
          ),
        ),
      )

      await expect(
        repository.setRoadmapPublished(LOADED, change),
      ).resolves.toEqual({ status: "unconfirmed" })
      expect(sent).toHaveLength(2)
      expect(reads).toEqual([])
    },
  )

  it("publishes: is unconfirmed when the replay answers a different published snapshot (STY-185 D9)", async () => {
    const repository = repositoryFor()
    const { sent, reads } = loseFirstAnswer(() =>
      HttpResponse.json(
        createTestRoadmapResponse({
          latestSnapshot: { id: OTHER_SNAPSHOT_ID, revision: 5 },
          publication: {
            snapshotId: OTHER_SNAPSHOT_ID,
            revision: 5,
            publishedAt: "2026-12-18T10:00:00Z",
          },
        }),
      ),
    )

    await expect(
      repository.setRoadmapPublished(LOADED, { published: true }),
    ).resolves.toEqual({ status: "unconfirmed" })
    expect(sent).toHaveLength(2)
    expect(reads).toEqual([])
  })

  it("is unconfirmed when the replay is lost too, sending it no more", async () => {
    const repository = repositoryFor()
    const { sent, reads } = loseFirstAnswer(() => HttpResponse.error())

    await expect(
      repository.setRoadmapPublished(LOADED, { published: true }),
    ).resolves.toEqual({ status: "unconfirmed" })
    expect(sent).toHaveLength(2)
    expect(reads).toEqual([])
  })
})

describe("ApiRoadmapRepository.newItemId (STY-155 S1)", () => {
  it("makes a new item's ID as a UUIDv7, the API's item key", () => {
    const repository = repositoryFor()

    const ids = [repository.newItemId(), repository.newItemId()]

    for (const id of ids) {
      // Version 7, and variant 10 (RFC 9562).
      expect(id).toMatch(UUID7)
    }
    expect(ids[0]).not.toBe(ids[1])
  })
})
