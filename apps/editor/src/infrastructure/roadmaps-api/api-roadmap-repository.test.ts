import { delay, HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapResponse } from "@roadmaps/api-types"

import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { NewRoadmapInput } from "@/domain/roadmap/new-roadmap"
import type { Organisation } from "@/domain/roadmap/organisation"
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

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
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

  it.each(
    LISTS.flatMap(([list, call]) =>
      [
        [
          "a refusal",
          () => envelope(403, "authz.forbidden"),
          { kind: "forbidden", status: 403, retryable: false },
        ],
        [
          "an answer outside the contract",
          () => HttpResponse.json({ [list]: [{ id: "x" }] }),
          { kind: "invalid-response", retryable: false },
        ],
        [
          "a request that did not complete",
          () => HttpResponse.error(),
          { kind: "network", retryable: true },
        ],
      ].map(
        ([name, answer, expected]) =>
          [list, name, call, answer, expected] as const,
      ),
    ),
  )("rejects the %s on %s", async (list, _name, call, answer, expected) => {
    answerGet(`/api/v1/tenants/dhcw/${list}`, answer as () => Response)

    const error: unknown = await call(repositoryFor()).catch(
      (reason: unknown) => reason,
    )

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject(expected as object)
  })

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
    published: false,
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
      answerAdd(() => refusal("roadmap.choice_not_listed", { fields }))

      await expect(repositoryFor().addRoadmap(newRoadmap())).resolves.toEqual({
        status: "choice-not-listed",
        fields,
      })
    },
  )

  it.each([
    ["no fields", {}],
    ["no field named", { fields: [] }],
    ["a field it can't name", { fields: ["familyId", "colour"] }],
    ["fields that are no list", { fields: "familyId" }],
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
      "a refusal",
      () => envelope(403, "authz.forbidden"),
      { kind: "forbidden", status: 403, retryable: false },
    ],
    [
      "a server failure",
      () => envelope(500, "server.internal_error"),
      { kind: "unknown", status: 500 },
    ],
    [
      "a key already used for another write",
      () => refusal("request.idempotency_conflict"),
      { kind: "unknown", status: 409, retryable: false },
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

/** Every repository method the API does not serve yet, with arguments of the right shape. */
const STUBBED: Record<
  Exclude<
    keyof RoadmapRepository,
    | "listRoadmaps"
    | "listFamilies"
    | "listCategories"
    | "listOrganisations"
    | "addRoadmap"
  >,
  (
    repository: RoadmapRepository,
    options: RepositoryReadOptions,
  ) => Promise<unknown>
> = {
  listRoadmapItems: (r, o) => r.listRoadmapItems("producta", o),
  publishRoadmapChanges: (r, o) =>
    r.publishRoadmapChanges("producta", { items: new Map() } as never, o),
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
