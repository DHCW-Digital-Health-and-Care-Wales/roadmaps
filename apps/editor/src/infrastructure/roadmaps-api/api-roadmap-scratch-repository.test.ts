import type {
  PutRoadmapScratchRequest,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import {
  type ItemChanges,
  type ItemRemoval,
  type NewItem,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiRoadmapRepository } from "./api-roadmap-repository"
import { ApiRoadmapScratchRepository } from "./api-roadmap-scratch-repository"
import { createRoadmapItemsRevisionStore } from "./roadmap-items-revisions"
import { errorEnvelope } from "./testing/error-envelope"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import { createTestRoadmapResponse } from "./testing/roadmap-response"
import { createTestStoredScratchResponse } from "./testing/roadmap-scratch-response"
import { toRoadmapItem } from "./to-roadmap-item"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"

const id = (suffix: string) => `0190f1c2-0000-7000-8000-0000000000${suffix}`
const ROADMAP_RESPONSE = createTestRoadmapResponse()
const ROADMAP_UUID = ROADMAP_RESPONSE.id
const ROADMAP = { itemsLocation: ROADMAP_UUID }
const SCRATCH_PATH = `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_UUID}/scratch`

const PATIENTS = id("01")
const PAPER_FORMS = id("02")
const CARERS = id("03")
const ORG_1 = id("11")
const BOOKING_ID = id("a1")
const WEARABLES_ID = id("a2")
const NEW_ITEM_ID = id("99")
const VERSION_1 = id("b1")
const VERSION_2 = id("b2")
const UPDATED_AT_1 = "2026-12-18T09:00:00Z"
const UPDATED_AT_2 = "2026-12-18T09:05:00Z"

const BOOKING_RESPONSE = createTestRoadmapItemResponse({
  id: BOOKING_ID,
  placement: "now",
  position: 0,
  title: { en: "Book GP appointments", cy: "Trefnu apwyntiadau" },
  tags: [
    { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
    { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
  ],
  organisationIds: [ORG_1],
  details: { en: "Choose a time\n- Morning", cy: null },
})

const WEARABLES_RESPONSE = createTestRoadmapItemResponse({
  id: WEARABLES_ID,
  placement: "later",
  position: 1,
  title: { en: "Wearables", cy: "Dyfeisiau gwisgadwy" },
  phase: { en: "Alpha", cy: "Alffa" },
  details: { en: "Steps", cy: "Camau" },
})

const BOOKING = toRoadmapItem(BOOKING_RESPONSE)
const WEARABLES = toRoadmapItem(WEARABLES_RESPONSE)

const BOOKING_EDIT: ItemChanges = {
  item: BOOKING,
  position: 0,
  fields: {
    title: { base: "Book GP appointments", value: "Book appointments" },
    tags: {
      base: "Patients, Paper forms",
      value: "Paper forms, Wheelchair users",
    },
  },
}

const WEARABLES_DORMANT_EDIT: ItemChanges = {
  item: WEARABLES,
  position: 1,
  fields: {
    title: { base: "Wearables", value: "Wearable devices" },
    tags: { base: "", value: "Dormant tag" },
  },
}

const WEARABLES_REMOVAL: ItemRemoval = { item: WEARABLES, position: 1 }

const NEW_ITEM: NewItem = {
  id: NEW_ITEM_ID,
  values: {
    title: "Video calls",
    description: "",
    expectedOutcome: "",
    phase: "",
    placement: "next",
    tags: "Wheelchair users",
    organisationIds: "",
    details: "",
  },
}

const SAMPLE_CHANGES: RoadmapChanges = {
  roadmap: { title: { base: "NHS Wales App", value: "NHS App" } },
  items: [BOOKING_EDIT, WEARABLES_DORMANT_EDIT],
  newItems: [NEW_ITEM],
  orders: [
    {
      placement: "next",
      base: [],
      items: [{ id: NEW_ITEM_ID }],
    },
  ],
  removals: [WEARABLES_REMOVAL],
}

function makeRepositories(tenantSlug = "dhcw") {
  const httpClient = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  const itemsRevisions = createRoadmapItemsRevisionStore()
  const roadmaps = new ApiRoadmapRepository({
    http: httpClient,
    tenantSlug,
    itemsRevisions,
  })
  const scratch = new ApiRoadmapScratchRepository({
    http: httpClient,
    tenantSlug,
    itemsRevisions,
  })
  return { scratch, roadmaps }
}

// Shared HTTP client headers, person-mismatch callbacks, path guards, Zod boundary
// parsing and error/retryable mappings are tested once on `createApiHttpClient` and
// `api-error.ts`; these tests cover this adapter's own outcomes, queries and no-replay
// choices.

describe("ApiRoadmapScratchRepository.itemsRevision (STY-225 S2)", () => {
  it("reads the per-tenant revision recorded by ApiRoadmapRepository.listRoadmapItems", async () => {
    let revision = 7
    server.use(
      http.get("/api/v1/tenants/dhcw/roadmaps", () =>
        HttpResponse.json({ roadmaps: [ROADMAP_RESPONSE] }),
      ),
      http.get(`/api/v1/tenants/dhcw/roadmaps/${ROADMAP_UUID}/items`, () =>
        HttpResponse.json({ items: [BOOKING_RESPONSE], revision }),
      ),
    )
    const { scratch, roadmaps } = makeRepositories()

    expect(scratch.itemsRevision(ROADMAP)).toBeUndefined()

    await roadmaps.listRoadmapItems("nhs-wales-app")
    expect(scratch.itemsRevision(ROADMAP)).toBe(7)

    revision = 11
    await roadmaps.listRoadmapItems("nhs-wales-app")
    expect(scratch.itemsRevision(ROADMAP)).toBe(11)
    expect(scratch.itemsRevision({ itemsLocation: id("ff") })).toBeUndefined()
  })
})

describe("ApiRoadmapScratchRepository.readScratch (STY-225 S2, STY-221 S1)", () => {
  it("returns absent on 200 { scratch: null }", async () => {
    server.use(
      http.get(SCRATCH_PATH, () => HttpResponse.json({ scratch: null })),
    )

    const { scratch } = makeRepositories()
    await expect(scratch.readScratch(ROADMAP, [BOOKING])).resolves.toEqual({
      status: "absent",
    })
  })

  it("returns unreadable on 409 scratch.unreadable", async () => {
    server.use(
      http.get(SCRATCH_PATH, () => errorEnvelope(409, "scratch.unreadable")),
    )

    const { scratch } = makeRepositories()
    await expect(scratch.readScratch(ROADMAP, [BOOKING])).resolves.toEqual({
      status: "unreadable",
    })
  })

  it("returns unreadable when a 200 scratch holds an unresolvable tag UUID", async () => {
    server.use(
      http.get(SCRATCH_PATH, () =>
        HttpResponse.json({
          scratch: createTestStoredScratchResponse({
            baseRevision: 7,
            expectedVersion: null,
            items: [
              {
                itemId: BOOKING_ID,
                fields: { tagIds: { base: [id("ee")], value: [] } },
              },
            ],
          }),
        }),
      ),
    )

    const { scratch } = makeRepositories()
    await expect(scratch.readScratch(ROADMAP, [BOOKING])).resolves.toEqual({
      status: "unreadable",
    })
  })

  it("rejects as invalid-response when baseRevision is less than 1", async () => {
    server.use(
      http.get(SCRATCH_PATH, () =>
        HttpResponse.json({
          scratch: createTestStoredScratchResponse({
            baseRevision: 0,
            expectedVersion: null,
          }),
        }),
      ),
    )

    const { scratch } = makeRepositories()
    await expect(scratch.readScratch(ROADMAP, [BOOKING])).rejects.toMatchObject(
      { kind: "invalid-response", retryable: false },
    )
  })

  it("returns not-found on 404 request.not_found", async () => {
    server.use(
      http.get(SCRATCH_PATH, () => errorEnvelope(404, "request.not_found")),
    )

    const { scratch } = makeRepositories()
    await expect(scratch.readScratch(ROADMAP, [BOOKING])).resolves.toEqual({
      status: "not-found",
    })
  })

  it("forwards the abort signal on read cancellation", async () => {
    const reason = new DOMException("Cancelled", "AbortError")
    const { scratch } = makeRepositories()

    await expect(
      scratch.readScratch(ROADMAP, [BOOKING], {
        signal: AbortSignal.abort(reason),
      }),
    ).rejects.toBe(reason)
  })

  it("encodes tenantSlug and roadmap itemsLocation as single path segments", async () => {
    const paths: string[] = []
    server.use(
      http.get(
        "/api/v1/tenants/:tenant/roadmaps/:roadmap/scratch",
        ({ request }) => {
          paths.push(new URL(request.url).pathname)
          return HttpResponse.json({ scratch: null })
        },
      ),
    )

    const { scratch } = makeRepositories("cwm aur/x")
    await scratch.readScratch({ itemsLocation: "a/b" }, [])

    expect(paths).toEqual([
      "/api/v1/tenants/cwm%20aur%2Fx/roadmaps/a%2Fb/scratch",
    ])
  })
})

describe("ApiRoadmapScratchRepository.writeScratch and HTTP round-trip (STY-225 S1–S2)", () => {
  it("round-trips write -> read over changed shared data -> write with zero POST /tags requests", async () => {
    const tagPosts: Request[] = []
    const puts: PutRoadmapScratchRequest[] = []
    let stored: StoredRoadmapScratchResponse | null = null

    server.use(
      http.post("/api/v1/tenants/dhcw/tags", ({ request }) => {
        tagPosts.push(request)
        return HttpResponse.json({ id: id("ff"), name: { en: "x", cy: null } })
      }),
      http.put(SCRATCH_PATH, async ({ request }) => {
        const body = (await request.json()) as PutRoadmapScratchRequest
        puts.push(body)
        const version = puts.length === 1 ? VERSION_1 : VERSION_2
        const updatedAt = puts.length === 1 ? UPDATED_AT_1 : UPDATED_AT_2
        stored = createTestStoredScratchResponse(body, {
          tenantTags: [
            { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
            {
              id: PAPER_FORMS,
              name: { en: "Paper forms", cy: "Ffurflenni papur" },
            },
          ],
          version,
          updatedAt,
        })
        return HttpResponse.json({ version, updatedAt })
      }),
      http.get(SCRATCH_PATH, () => HttpResponse.json({ scratch: stored })),
    )

    const { scratch } = makeRepositories()

    const created = await scratch.writeScratch(ROADMAP, {
      changes: SAMPLE_CHANGES,
      baseRevision: 7,
      expectedVersion: null,
    })
    expect(created.status).toBe("written")
    if (created.status !== "written") return
    expect(created.version).toBe(VERSION_1)
    expect(created.updatedAt).toBe(Date.parse(UPDATED_AT_1))
    expect(created.pendingTags.map(({ name }) => name.en)).toEqual([
      "Wheelchair users",
      "Dormant tag",
    ])
    expect(created.resolvedTags).toEqual([])

    // Co-lead modified both items while the tab was closed.
    const changedItems = [
      toRoadmapItem(
        createTestRoadmapItemResponse({
          id: WEARABLES_ID,
          placement: "now",
          position: 0,
          title: { en: "Co-lead wearables", cy: null },
          phase: { en: "Live", cy: null },
          details: null,
        }),
      ),
      toRoadmapItem(
        createTestRoadmapItemResponse({
          id: BOOKING_ID,
          placement: "later",
          position: 1,
          title: { en: "Co-lead booking", cy: null },
          tags: [],
        }),
      ),
    ]

    const loaded = await scratch.readScratch(ROADMAP, changedItems)
    expect(loaded.status).toBe("loaded")
    if (loaded.status !== "loaded") return
    expect(loaded.scratch.baseRevision).toBe(7)
    expect(loaded.scratch.version).toBe(VERSION_1)
    expect(loaded.scratch.reconciliation).toEqual({
      droppedOrphanCount: 0,
      changed: false,
    })

    const updated = await scratch.writeScratch(ROADMAP, {
      changes: loaded.scratch.changes,
      baseRevision: loaded.scratch.baseRevision,
      expectedVersion: loaded.scratch.version,
      pendingTags: loaded.scratch.pendingTags,
      resolvedTags: loaded.scratch.resolvedTags,
    })
    expect(updated.status).toBe("written")
    if (updated.status !== "written") return
    expect(updated.version).toBe(VERSION_2)
    expect(updated.pendingTags).toEqual(created.pendingTags)

    // Second PUT preserves the exact original bases, baseline, dormant edit and pending tag IDs.
    expect(puts[1]).toEqual({
      ...puts[0],
      expectedVersion: VERSION_1,
    })
    expect(tagPosts).toEqual([])
  })

  it("round-trips a stored scratch holding resolved tenant tag IDs only in pending values without calling POST /tags", async () => {
    const tagPosts: Request[] = []
    const puts: PutRoadmapScratchRequest[] = []
    const initialBody: PutRoadmapScratchRequest = {
      baseRevision: 7,
      expectedVersion: null,
      roadmap: {},
      items: [
        {
          itemId: BOOKING_ID,
          fields: { tagIds: { base: [PATIENTS], value: [PATIENTS, CARERS] } },
        },
      ],
      newItems: [
        {
          id: NEW_ITEM_ID,
          title: "Video calls",
          placement: "next",
          description: null,
          expectedOutcome: null,
          phase: null,
          details: null,
          tagIds: [CARERS],
          organisationIds: [],
        },
      ],
      orders: [],
      removals: [],
      newTags: [],
    }
    const stored = createTestStoredScratchResponse(initialBody, {
      tenantTags: [
        { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
        { id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } },
      ],
      version: VERSION_1,
      updatedAt: UPDATED_AT_1,
    })

    server.use(
      http.post("/api/v1/tenants/dhcw/tags", ({ request }) => {
        tagPosts.push(request)
        return HttpResponse.json({ id: id("ff"), name: { en: "x", cy: null } })
      }),
      http.get(SCRATCH_PATH, () => HttpResponse.json({ scratch: stored })),
      http.put(SCRATCH_PATH, async ({ request }) => {
        puts.push((await request.json()) as PutRoadmapScratchRequest)
        return HttpResponse.json({
          version: VERSION_2,
          updatedAt: UPDATED_AT_2,
        })
      }),
    )

    const { scratch } = makeRepositories()
    const loaded = await scratch.readScratch(ROADMAP, [BOOKING])
    expect(loaded.status).toBe("loaded")
    if (loaded.status !== "loaded") return

    const written = await scratch.writeScratch(ROADMAP, {
      changes: loaded.scratch.changes,
      baseRevision: loaded.scratch.baseRevision,
      expectedVersion: loaded.scratch.version,
      pendingTags: loaded.scratch.pendingTags,
      resolvedTags: loaded.scratch.resolvedTags,
    })
    expect(written.status).toBe("written")
    if (written.status !== "written") return
    expect(written.resolvedTags).toEqual(loaded.scratch.resolvedTags)
    expect(puts[0]).toEqual({
      ...initialBody,
      expectedVersion: VERSION_1,
    })
    expect(tagPosts).toEqual([])
  })

  it("returns version-conflict on 409 scratch.version_conflict", async () => {
    server.use(
      http.put(SCRATCH_PATH, () =>
        errorEnvelope(409, "scratch.version_conflict"),
      ),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.writeScratch(ROADMAP, {
        changes: SAMPLE_CHANGES,
        baseRevision: 7,
        expectedVersion: VERSION_1,
      }),
    ).resolves.toEqual({ status: "version-conflict" })
  })

  it.each([
    ["422 request.invalid", () => errorEnvelope(422, "request.invalid")],
    ["plain-text 400", () => new Response("Bad request", { status: 400 })],
    ["plain-text 413", () => new Response("Too large", { status: 413 })],
    ["envelope-less 422", () => new Response("Unprocessable", { status: 422 })],
  ])("returns non-retryable invalid outcome on %s", async (_label, answer) => {
    server.use(http.put(SCRATCH_PATH, answer))

    const { scratch } = makeRepositories()
    await expect(
      scratch.writeScratch(ROADMAP, {
        changes: SAMPLE_CHANGES,
        baseRevision: 7,
        expectedVersion: null,
      }),
    ).resolves.toEqual({ status: "invalid" })
  })

  it("returns not-found on 404 request.not_found", async () => {
    server.use(
      http.put(SCRATCH_PATH, () => errorEnvelope(404, "request.not_found")),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.writeScratch(ROADMAP, {
        changes: SAMPLE_CHANGES,
        baseRevision: 7,
        expectedVersion: null,
      }),
    ).resolves.toEqual({ status: "not-found" })
  })

  it("never replays PUT on network failure (EPC-027 delivery-notes)", async () => {
    let calls = 0
    server.use(
      http.put(SCRATCH_PATH, () => {
        calls += 1
        return HttpResponse.error()
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.writeScratch(ROADMAP, {
        changes: SAMPLE_CHANGES,
        baseRevision: 7,
        expectedVersion: null,
      }),
    ).rejects.toMatchObject({ kind: "network", retryable: true })
    expect(calls).toBe(1)
  })
})

describe("ApiRoadmapScratchRepository.discardScratch (STY-225 S2, STY-220 S3)", () => {
  it("sends structured ?expectedVersion query for versioned discard", async () => {
    const urls: URL[] = []
    server.use(
      http.delete(SCRATCH_PATH, ({ request }) => {
        urls.push(new URL(request.url))
        return HttpResponse.json({ status: "ok" })
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.discardScratch(ROADMAP, {
        mode: "versioned",
        expectedVersion: VERSION_1,
      }),
    ).resolves.toEqual({ status: "discarded" })

    expect(urls[0]?.pathname).toBe(SCRATCH_PATH)
    expect(urls[0]?.search).toBe(`?expectedVersion=${VERSION_1}`)
  })

  it("omits the query string for explicit unconditional recovery (409 scratch.unreadable)", async () => {
    const rawUrls: string[] = []
    server.use(
      http.delete(SCRATCH_PATH, ({ request }) => {
        rawUrls.push(request.url)
        return HttpResponse.json({ status: "ok" })
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.discardScratch(ROADMAP, { mode: "unconditional" }),
    ).resolves.toEqual({ status: "discarded" })

    expect(new URL(rawUrls[0] ?? "").pathname).toBe(SCRATCH_PATH)
    expect(rawUrls[0]?.includes("?")).toBe(false)
  })

  it("returns version-conflict on 409 scratch.version_conflict", async () => {
    server.use(
      http.delete(SCRATCH_PATH, () =>
        errorEnvelope(409, "scratch.version_conflict"),
      ),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.discardScratch(ROADMAP, {
        mode: "versioned",
        expectedVersion: VERSION_1,
      }),
    ).resolves.toEqual({ status: "version-conflict" })
  })

  it("returns not-found on 404 request.not_found", async () => {
    server.use(
      http.delete(SCRATCH_PATH, () => errorEnvelope(404, "request.not_found")),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.discardScratch(ROADMAP, { mode: "unconditional" }),
    ).resolves.toEqual({ status: "not-found" })
  })

  it("never replays DELETE on network failure", async () => {
    let calls = 0
    server.use(
      http.delete(SCRATCH_PATH, () => {
        calls += 1
        return HttpResponse.error()
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.discardScratch(ROADMAP, { mode: "unconditional" }),
    ).rejects.toMatchObject({ kind: "network", retryable: true })
    expect(calls).toBe(1)
  })

  it("refuses a blank expectedVersion in versioned mode before sending a request", async () => {
    let calls = 0
    server.use(
      http.delete(SCRATCH_PATH, () => {
        calls += 1
        return HttpResponse.json({ status: "ok" })
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.discardScratch(ROADMAP, {
        mode: "versioned",
        expectedVersion: "  ",
      }),
    ).rejects.toBeInstanceOf(AppError)
    expect(calls).toBe(0)
  })
})

describe("ApiRoadmapScratchRepository non-outcome refusals (STY-225 S2)", () => {
  it.each([
    [
      "readScratch",
      "get" as const,
      403,
      "authz.forbidden",
      "forbidden",
      (scratch: ApiRoadmapScratchRepository) =>
        scratch.readScratch(ROADMAP, [BOOKING]),
    ],
    [
      "writeScratch",
      "put" as const,
      401,
      "auth.unauthenticated",
      "unauthenticated",
      (scratch: ApiRoadmapScratchRepository) =>
        scratch.writeScratch(ROADMAP, {
          changes: SAMPLE_CHANGES,
          baseRevision: 7,
          expectedVersion: null,
        }),
    ],
    [
      "discardScratch",
      "delete" as const,
      403,
      "authz.forbidden",
      "forbidden",
      (scratch: ApiRoadmapScratchRepository) =>
        scratch.discardScratch(ROADMAP, {
          mode: "versioned",
          expectedVersion: VERSION_1,
        }),
    ],
  ])(
    "rethrows %s %i refusal for the caller instead of swallowing it as an outcome",
    async (_name, method, status, code, kind, call) => {
      server.use(http[method](SCRATCH_PATH, () => errorEnvelope(status, code)))

      const { scratch } = makeRepositories()
      await expect(call(scratch)).rejects.toMatchObject({ kind })
    },
  )
})
