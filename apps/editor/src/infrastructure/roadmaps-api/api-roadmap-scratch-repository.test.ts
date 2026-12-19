import type {
  MatchOrAddTagRequest,
  PublishRoadmapRequest,
  PutRoadmapScratchRequest,
  SaveAndPublishRoadmapRequest,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"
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
import {
  BOOKING,
  BOOKING_EDIT,
  BOOKING_ID,
  BOOKING_RESPONSE,
  CARERS,
  NEW_ITEM_ID,
  scratchTestId,
  simulateServerStore,
  TENANT_TAGS,
  UPDATED_AT_1,
  UPDATED_AT_2,
  VERSION_1,
  VERSION_2,
  VIDEO_CALLS,
  WEARABLES_DORMANT_EDIT,
  WEARABLES_ID,
  WEARABLES_REMOVAL,
} from "./testing/scratch-fixtures"
import { toRoadmap } from "./to-roadmap"
import { toRoadmapItem } from "./to-roadmap-item"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"

const ROADMAP_RESPONSE = createTestRoadmapResponse()
const ROADMAP_UUID = ROADMAP_RESPONSE.id
const ROADMAP = { itemsLocation: ROADMAP_UUID }
const ROADMAP_PATH = `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_UUID}`
const SCRATCH_PATH = `${ROADMAP_PATH}/scratch`
const TAGS_PATH = "/api/v1/tenants/dhcw/tags"

const RESOLVED_CARERS: ScratchTag = {
  id: CARERS,
  en: "Carers",
  cy: "Gofalwyr",
}

const SAMPLE_CHANGES: RoadmapChanges = {
  roadmap: { title: { base: "NHS Wales App", value: "NHS App" } },
  items: [BOOKING_EDIT, WEARABLES_DORMANT_EDIT],
  newItems: [
    {
      ...VIDEO_CALLS,
      values: { ...VIDEO_CALLS.values, tags: "Carers, Wheelchair users" },
    },
  ],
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
    expect(
      scratch.itemsRevision({ itemsLocation: scratchTestId("ff") }),
    ).toBeUndefined()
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
                fields: { tagIds: { base: [scratchTestId("ee")], value: [] } },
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
  it("round-trips write -> read over changed shared data -> write (including pending and resolved tags) with zero POST /tags requests", async () => {
    const tagPosts: Request[] = []
    const puts: PutRoadmapScratchRequest[] = []
    let stored: StoredRoadmapScratchResponse | null = null

    server.use(
      http.post("/api/v1/tenants/dhcw/tags", ({ request }) => {
        tagPosts.push(request)
        return HttpResponse.json({
          id: scratchTestId("ff"),
          name: { en: "x", cy: null },
        })
      }),
      http.put(SCRATCH_PATH, async ({ request }) => {
        const body = (await request.json()) as PutRoadmapScratchRequest
        puts.push(body)
        const version = puts.length === 1 ? VERSION_1 : VERSION_2
        const updatedAt = puts.length === 1 ? UPDATED_AT_1 : UPDATED_AT_2
        stored = simulateServerStore(body, TENANT_TAGS, version, updatedAt)
        return HttpResponse.json({ version, updatedAt })
      }),
      http.get(SCRATCH_PATH, () => HttpResponse.json({ scratch: stored })),
    )

    const { scratch } = makeRepositories()

    const created = await scratch.writeScratch(ROADMAP, {
      changes: SAMPLE_CHANGES,
      baseRevision: 7,
      expectedVersion: null,
      resolvedTags: [RESOLVED_CARERS],
    })
    expect(created.status).toBe("written")
    if (created.status !== "written") return
    expect(created.version).toBe(VERSION_1)
    expect(created.updatedAt).toBe(Date.parse(UPDATED_AT_1))
    expect(created.pendingTags.map(({ en }) => en)).toEqual([
      "Wheelchair users",
      "Home Visits",
      "Dormant only",
    ])
    expect(created.resolvedTags).toEqual([RESOLVED_CARERS])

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
    expect(loaded.scratch.resolvedTags).toEqual([RESOLVED_CARERS])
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
    expect(updated.resolvedTags).toEqual([RESOLVED_CARERS])

    // Second PUT preserves the exact original bases, baseline, dormant edit and tag IDs.
    expect(puts[1]).toEqual({
      ...puts[0],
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

describe("ApiRoadmapScratchRepository.resolveTags (STY-226 S1, STY-186 D2, D9)", () => {
  it("resolves pending tags via POST /tags with their stable UUIDv7 and flags swapped existing tenant IDs", async () => {
    const posted: { body: MatchOrAddTagRequest; key: string | null }[] = []
    const existingTenantId = scratchTestId("77")
    const pendingNewId = scratchTestId("81")
    const pendingMatchedId = scratchTestId("82")

    server.use(
      http.post(TAGS_PATH, async ({ request }) => {
        const body = (await request.json()) as MatchOrAddTagRequest
        posted.push({ body, key: request.headers.get("Idempotency-Key") })
        if (body.name.en === "Matched tag") {
          return HttpResponse.json({
            id: existingTenantId,
            name: { en: "Matched tag", cy: "Tag wedi'i baru" },
          })
        }
        return HttpResponse.json({
          id: body.id,
          name: { en: body.name.en, cy: null },
        })
      }),
    )

    const { scratch } = makeRepositories()
    const outcome = await scratch.resolveTags([
      { id: pendingNewId, en: "  Outpatients  " },
      { id: pendingMatchedId, en: "Matched   tag" },
      { id: null, en: "Fresh tag" },
    ])

    expect(outcome.status).toBe("resolved")
    if (outcome.status !== "resolved") return
    expect(outcome.tags).toHaveLength(3)
    expect(outcome.tags[0]).toEqual({
      requestedId: pendingNewId,
      requestedEn: "Outpatients",
      tag: { id: pendingNewId, en: "Outpatients", cy: "" },
    })
    expect(outcome.tags[1]).toEqual({
      requestedId: pendingMatchedId,
      requestedEn: "Matched tag",
      tag: { id: existingTenantId, en: "Matched tag", cy: "Tag wedi'i baru" },
    })
    expect(outcome.tags[2]?.requestedId).toBe(outcome.tags[2]?.tag.id)
    expect(outcome.tags[2]?.requestedEn).toBe("Fresh tag")
    expect(outcome.tags[2]?.tag.en).toBe("Fresh tag")
    expect(posted.map(({ body }) => body.name.en)).toEqual([
      "Outpatients",
      "Matched tag",
      "Fresh tag",
    ])
    expect(posted.every(({ key }) => key !== null && key.length > 0)).toBe(true)
  })

  it("returns retired tag names alongside any tags already resolved on 409 tag.retired", async () => {
    const activeId = scratchTestId("83")
    const retiredId = scratchTestId("84")
    server.use(
      http.post(TAGS_PATH, async ({ request }) => {
        const body = (await request.json()) as MatchOrAddTagRequest
        if (body.name.en === "Retired tag") {
          return errorEnvelope(409, "tag.retired")
        }
        return HttpResponse.json({
          id: body.id,
          name: { en: body.name.en, cy: null },
        })
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.resolveTags([
        { id: activeId, en: "Active tag" },
        { id: retiredId, en: "Retired tag" },
      ]),
    ).resolves.toEqual({
      status: "retired",
      retired: [{ en: "Retired tag", cy: "" }],
      resolved: [
        {
          requestedId: activeId,
          requestedEn: "Active tag",
          tag: { id: activeId, en: "Active tag", cy: "" },
        },
      ],
    })
  })

  it("rejects a blank tag name before sending any POST /tags request", async () => {
    let calls = 0
    server.use(
      http.post(TAGS_PATH, () => {
        calls += 1
        return HttpResponse.json({
          id: scratchTestId("86"),
          name: { en: "Valid", cy: null },
        })
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.resolveTags([
        { id: scratchTestId("86"), en: "Valid" },
        { id: scratchTestId("87"), en: "   " },
      ]),
    ).rejects.toThrow()
    expect(calls).toBe(0)
  })

  it("never replays POST /tags on network failure", async () => {
    let calls = 0
    server.use(
      http.post(TAGS_PATH, () => {
        calls += 1
        return HttpResponse.error()
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.resolveTags([{ id: scratchTestId("85"), en: "Flaky" }]),
    ).rejects.toThrow()
    expect(calls).toBe(1)
  })
})

describe("ApiRoadmapScratchRepository.saveAndPublish & saveDraft (STY-226 S1–S2, STY-186 D16, STY-227 S1–S2, STY-187 D6)", () => {
  it("posts POST .../save-and-publish with scratchVersion and optional trimmed note (D16) and treats an unpublished answer as unconfirmed", async () => {
    const bodies: SaveAndPublishRoadmapRequest[] = []
    const publishedResponse = createTestRoadmapResponse()
    let published = true
    server.use(
      http.post(`${ROADMAP_PATH}/save-and-publish`, async ({ request }) => {
        bodies.push((await request.json()) as SaveAndPublishRoadmapRequest)
        return HttpResponse.json(
          published
            ? publishedResponse
            : createTestRoadmapResponse({ publication: null }),
        )
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveAndPublish(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
        note: "  Publish Q2 milestones  ",
      }),
    ).resolves.toEqual({
      status: "saved",
      public: true,
      roadmap: toRoadmap(publishedResponse),
      replayed: false,
    })
    expect(bodies).toEqual([
      { scratchVersion: VERSION_1, note: "Publish Q2 milestones" },
    ])

    published = false
    await expect(
      scratch.saveAndPublish(ROADMAP, {
        scratchVersion: VERSION_2,
        changes: SAMPLE_CHANGES,
        note: "   ",
      }),
    ).resolves.toEqual({ status: "unconfirmed" })
    expect(bodies[1]).toStrictEqual({ scratchVersion: VERSION_2 })
  })

  it("returns unconfirmed when every save answer is lost on the network", async () => {
    server.use(http.post(`${ROADMAP_PATH}/save`, () => HttpResponse.error()))

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).resolves.toEqual({ status: "unconfirmed" })
  })

  it("rethrows a 500 error with its status intact", async () => {
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () =>
        errorEnvelope(500, "request.internal_error"),
      ),
    )
    const { scratch } = makeRepositories()

    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).rejects.toMatchObject({ status: 500 })
  })

  it("returns version-conflict on first-attempt 409 scratch.version_conflict without retrying", async () => {
    let calls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () => {
        calls += 1
        return errorEnvelope(409, "scratch.version_conflict")
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).resolves.toEqual({ status: "version-conflict" })
    expect(calls).toBe(1)
  })

  it("returns unconfirmed when a lost save answer replays into 409 scratch.version_conflict (STY-187 D11)", async () => {
    let calls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () => {
        calls += 1
        if (calls === 1) return HttpResponse.error()
        return errorEnvelope(409, "scratch.version_conflict")
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).resolves.toEqual({ status: "unconfirmed" })
    expect(calls).toBe(2)
  })

  it("returns unreadable on 409 scratch.unreadable and roadmap-not-found on 404", async () => {
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () =>
        errorEnvelope(409, "scratch.unreadable"),
      ),
    )
    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).resolves.toEqual({ status: "unreadable" })

    server.use(
      http.post(`${ROADMAP_PATH}/save`, () =>
        errorEnvelope(404, "request.not_found"),
      ),
    )
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).resolves.toEqual({ status: "roadmap-not-found" })
  })

  it("maps 409 roadmap.conflict and 409 roadmap.choice_not_listed using resolved and pending tag names", async () => {
    const resolvedWheelchair: ScratchTag = {
      id: scratchTestId("88"),
      en: "Wheelchair users",
      cy: "",
    }
    const resolvedHomeVisits: ScratchTag = {
      id: scratchTestId("89"),
      en: "Home Visits",
      cy: "",
    }

    server.use(
      http.post(`${ROADMAP_PATH}/save`, () =>
        errorEnvelope(409, "roadmap.conflict", {
          roadmapConflicts: [{ field: "title", current: "Co-lead title" }],
          itemConflicts: [],
          orderConflicts: [],
          removalConflicts: [],
          missingItemIds: [],
        }),
      ),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
        resolvedTags: [RESOLVED_CARERS, resolvedWheelchair, resolvedHomeVisits],
      }),
    ).resolves.toMatchObject({
      status: "refused",
      conflicts: [
        {
          subject: "roadmap",
          field: "title",
          base: "NHS Wales App",
          pending: "NHS App",
          current: "Co-lead title",
        },
      ],
      missingItems: [],
    })

    server.use(
      http.post(`${ROADMAP_PATH}/save`, () =>
        errorEnvelope(409, "roadmap.choice_not_listed", {
          fields: [],
          items: [
            {
              itemId: BOOKING_ID,
              tagIds: [resolvedWheelchair.id],
              organisationIds: [],
            },
          ],
        }),
      ),
    )
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
        resolvedTags: [RESOLVED_CARERS, resolvedWheelchair, resolvedHomeVisits],
      }),
    ).resolves.toEqual({
      status: "not-listed",
      unlisted: {
        fields: [],
        tags: [{ en: "Wheelchair users", cy: "" }],
        organisationIds: [],
      },
    })
  })

  it.each([
    ["save-draft", "save", null],
    ["save-and-publish", "save-and-publish", scratchTestId("cc")],
  ] as const)(
    "returns the fresh roadmap with draftStatus from %s so standalone publish pins the saved snapshot without a second cache (STY-227 S1)",
    async (mode, route, publishedSnapshotId) => {
      const savedSnapshotId = scratchTestId("cc")
      const savedResponse = createTestRoadmapResponse({
        latestSnapshot: { id: savedSnapshotId, revision: 8 },
        publication:
          publishedSnapshotId === null
            ? null
            : {
                snapshotId: publishedSnapshotId,
                revision: 8,
                publishedAt: "2026-12-18T10:00:00Z",
              },
        hasUnpublishedChanges: publishedSnapshotId === null,
      })
      const publishedBodies: unknown[] = []
      server.use(
        http.post(`${ROADMAP_PATH}/${route}`, () =>
          HttpResponse.json(savedResponse),
        ),
        http.post(`${ROADMAP_PATH}/publish`, async ({ request }) => {
          publishedBodies.push(await request.json())
          return HttpResponse.json(
            createTestRoadmapResponse({
              latestSnapshot: { id: savedSnapshotId, revision: 8 },
              publication: {
                snapshotId: savedSnapshotId,
                revision: 8,
                publishedAt: "2026-12-18T10:01:00Z",
              },
            }),
          )
        }),
      )
      const { roadmaps, scratch } = makeRepositories()

      const saved =
        mode === "save-draft"
          ? await scratch.saveDraft(ROADMAP, {
              scratchVersion: VERSION_1,
              changes: SAMPLE_CHANGES,
            })
          : await scratch.saveAndPublish(ROADMAP, {
              scratchVersion: VERSION_1,
              changes: SAMPLE_CHANGES,
            })
      expect(saved.status).toBe("saved")
      if (saved.status !== "saved") return

      await expect(
        roadmaps.setRoadmapPublished(saved.roadmap, { published: true }),
      ).resolves.toEqual({ status: "set" })

      expect(publishedBodies).toEqual([
        {
          snapshotId: savedSnapshotId,
          expectedPublishedSnapshotId: publishedSnapshotId,
        },
      ])
    },
  )

  it.each([
    ["save-draft", "save"],
    ["save-and-publish", "save-and-publish"],
  ] as const)(
    "rejects %s with AppError('forbidden') on 403 authz.forbidden",
    async (mode, route) => {
      server.use(
        http.post(`${ROADMAP_PATH}/${route}`, () =>
          errorEnvelope(403, "authz.forbidden"),
        ),
      )

      const { scratch } = makeRepositories()
      await expect(
        mode === "save-draft"
          ? scratch.saveDraft(ROADMAP, {
              scratchVersion: VERSION_1,
              changes: SAMPLE_CHANGES,
            })
          : scratch.saveAndPublish(ROADMAP, {
              scratchVersion: VERSION_1,
              changes: SAMPLE_CHANGES,
            }),
      ).rejects.toMatchObject({ kind: "forbidden" })
    },
  )

  it.each([
    ["save-draft", "save"],
    ["save-and-publish", "save-and-publish"],
  ] as const)(
    "returns unconfirmed when a lost %s answer replays into 403 authz.forbidden (STY-217)",
    async (mode, route) => {
      let calls = 0
      server.use(
        http.post(`${ROADMAP_PATH}/${route}`, () => {
          calls += 1
          if (calls === 1) return HttpResponse.error()
          return errorEnvelope(403, "authz.forbidden")
        }),
      )

      const { scratch } = makeRepositories()
      await expect(
        mode === "save-draft"
          ? scratch.saveDraft(ROADMAP, {
              scratchVersion: VERSION_1,
              changes: SAMPLE_CHANGES,
            })
          : scratch.saveAndPublish(ROADMAP, {
              scratchVersion: VERSION_1,
              changes: SAMPLE_CHANGES,
            }),
      ).resolves.toEqual({ status: "unconfirmed" })
      expect(calls).toBe(2)
    },
  )

  it("maps 409 roadmap.snapshot_unreadable on save-and-publish to snapshot-unreadable (STY-217)", async () => {
    server.use(
      http.post(`${ROADMAP_PATH}/save-and-publish`, () =>
        errorEnvelope(409, "roadmap.snapshot_unreadable"),
      ),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveAndPublish(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).resolves.toEqual({ status: "snapshot-unreadable" })
  })
})

describe("ApiRoadmapScratchRepository.saveDraft (STY-227 S1–S2, STY-187 D6–D9, D11)", () => {
  it("posts POST .../save omitting republishIfPublished and returns the fresh roadmap with draftStatus and replayed: false", async () => {
    const bodies: Record<string, unknown>[] = []
    const priorPublishedId = scratchTestId("d1")
    const draftSnapshotId = scratchTestId("d2")
    const response = createTestRoadmapResponse({
      latestSnapshot: { id: draftSnapshotId, revision: 9 },
      publication: {
        snapshotId: priorPublishedId,
        revision: 8,
        publishedAt: "2026-12-17T09:00:00Z",
      },
      hasUnpublishedChanges: true,
    })
    server.use(
      http.post(`${ROADMAP_PATH}/save`, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(response)
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).resolves.toEqual({
      status: "saved",
      public: true,
      roadmap: toRoadmap(response),
      replayed: false,
    })

    expect(bodies).toStrictEqual([{ scratchVersion: VERSION_1 }])
  })

  it("sends a trimmed note on saveDraft, omits blank/null/undefined notes, and never puts note in thrown errors", async () => {
    const bodies: Record<string, unknown>[] = []
    const response = createTestRoadmapResponse({
      latestSnapshot: { id: scratchTestId("d3"), revision: 10 },
      publication: null,
      hasUnpublishedChanges: true,
    })
    server.use(
      http.post(`${ROADMAP_PATH}/save`, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(response)
      }),
    )

    const { scratch } = makeRepositories()
    await scratch.saveDraft(ROADMAP, {
      scratchVersion: VERSION_1,
      changes: SAMPLE_CHANGES,
      note: "  Aligned dates with autumn board  ",
    })
    await scratch.saveDraft(ROADMAP, {
      scratchVersion: VERSION_1,
      changes: SAMPLE_CHANGES,
      note: "   \n\t  ",
    })
    await scratch.saveDraft(ROADMAP, {
      scratchVersion: VERSION_1,
      changes: SAMPLE_CHANGES,
      note: null,
    })

    expect(bodies).toStrictEqual([
      {
        scratchVersion: VERSION_1,
        note: "Aligned dates with autumn board",
      },
      { scratchVersion: VERSION_1 },
      { scratchVersion: VERSION_1 },
    ])

    // Failure must never echo the tenant-visible note into error messages or params.
    const secretNote = "Sensitive draft note never echoed"
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () =>
        errorEnvelope(500, "request.internal_error"),
      ),
    )
    let caught: unknown
    try {
      await scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
        note: secretNote,
      })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(AppError)
    expect(JSON.stringify(caught)).not.toContain(secretNote)
    expect((caught as Error).message).not.toContain(secretNote)
  })

  it("marks replayed: true when a lost saveDraft is answered by a replay carrying a co-lead's newer snapshot (STY-187 D9)", async () => {
    let calls = 0
    const coLeadSnapshotId = scratchTestId("d4")
    const newerResponse = createTestRoadmapResponse({
      latestSnapshot: { id: coLeadSnapshotId, revision: 12 },
      publication: null,
      hasUnpublishedChanges: true,
    })
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () => {
        calls += 1
        if (calls === 1) return HttpResponse.error()
        return HttpResponse.json(newerResponse)
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
        note: "My draft note",
      }),
    ).resolves.toEqual({
      status: "saved",
      public: false,
      roadmap: toRoadmap(newerResponse),
      replayed: true,
    })
    expect(calls).toBe(2)
  })

  it("distinguishes first-attempt vs replayed 409 scratch.version_conflict on saveDraft (STY-187 D11)", async () => {
    let firstAttemptCalls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () => {
        firstAttemptCalls += 1
        return errorEnvelope(409, "scratch.version_conflict")
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
      }),
    ).resolves.toEqual({ status: "version-conflict" })
    expect(firstAttemptCalls).toBe(1)

    let replayCalls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () => {
        replayCalls += 1
        if (replayCalls === 1) return HttpResponse.error()
        return errorEnvelope(409, "scratch.version_conflict")
      }),
    )

    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: VERSION_1,
        changes: SAMPLE_CHANGES,
        note: "Draft before lost answer",
      }),
    ).resolves.toEqual({ status: "unconfirmed" })
    expect(replayCalls).toBe(2)
  })

  it("rejects a blank scratchVersion before sending any HTTP request", async () => {
    let calls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/save`, () => {
        calls += 1
        return HttpResponse.json(createTestRoadmapResponse())
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: "   ",
        changes: SAMPLE_CHANGES,
      }),
    ).rejects.toMatchObject({ kind: "unknown" })
    expect(calls).toBe(0)
  })
})

describe("ApiRoadmapScratchRepository.publishSnapshot (STY-227 S1, STY-187 D7–D9)", () => {
  const TARGET_SNAPSHOT_ID = scratchTestId("e1")
  const PRIOR_PUBLISHED_ID = scratchTestId("e0")

  it.each([null, PRIOR_PUBLISHED_ID] as const)(
    "posts both confirmed snapshot IDs (%s) without writing scratch, resolving tags or sending a note, and returns the fresh roadmap",
    async (expectedPublishedSnapshotId) => {
      const bodies: Record<string, unknown>[] = []
      let scratchPuts = 0
      let tagPosts = 0
      const response = createTestRoadmapResponse({
        latestSnapshot: { id: TARGET_SNAPSHOT_ID, revision: 11 },
        publication: {
          snapshotId: TARGET_SNAPSHOT_ID,
          revision: 11,
          publishedAt: "2026-12-18T11:00:00Z",
        },
        hasUnpublishedChanges: false,
      })
      server.use(
        http.put(SCRATCH_PATH, () => {
          scratchPuts += 1
          return HttpResponse.json({})
        }),
        http.post(TAGS_PATH, () => {
          tagPosts += 1
          return HttpResponse.json({})
        }),
        http.post(`${ROADMAP_PATH}/publish`, async ({ request }) => {
          bodies.push((await request.json()) as Record<string, unknown>)
          return HttpResponse.json(response)
        }),
      )

      const { scratch } = makeRepositories()
      await expect(
        scratch.publishSnapshot(ROADMAP, {
          snapshotId: TARGET_SNAPSHOT_ID,
          expectedPublishedSnapshotId,
        }),
      ).resolves.toEqual({
        status: "published",
        roadmap: toRoadmap(response),
        replayed: false,
      })

      expect(bodies).toStrictEqual([
        {
          snapshotId: TARGET_SNAPSHOT_ID,
          expectedPublishedSnapshotId,
        } satisfies PublishRoadmapRequest,
      ])
      expect(scratchPuts).toBe(0)
      expect(tagPosts).toBe(0)
    },
  )

  it("marks replayed: true when a lost publishSnapshot replay answers with the pinned snapshot published", async () => {
    let calls = 0
    const response = createTestRoadmapResponse({
      latestSnapshot: { id: TARGET_SNAPSHOT_ID, revision: 11 },
      publication: {
        snapshotId: TARGET_SNAPSHOT_ID,
        revision: 11,
        publishedAt: "2026-12-18T11:00:00Z",
      },
      hasUnpublishedChanges: false,
    })
    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () => {
        calls += 1
        if (calls === 1) return HttpResponse.error()
        return HttpResponse.json(response)
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: PRIOR_PUBLISHED_ID,
      }),
    ).resolves.toEqual({
      status: "published",
      roadmap: toRoadmap(response),
      replayed: true,
    })
    expect(calls).toBe(2)
  })

  it.each([
    [
      "a different snapshot published",
      createTestRoadmapResponse({
        publication: {
          snapshotId: scratchTestId("e9"),
          revision: 12,
          publishedAt: "2026-12-18T11:05:00Z",
        },
      }),
    ],
    [
      "the roadmap unpublished",
      createTestRoadmapResponse({ publication: null }),
    ],
  ])(
    "returns unconfirmed when publishSnapshot replay answers with %s",
    async (_label, response) => {
      let calls = 0
      server.use(
        http.post(`${ROADMAP_PATH}/publish`, () => {
          calls += 1
          if (calls === 1) return HttpResponse.error()
          return HttpResponse.json(response)
        }),
      )

      const { scratch } = makeRepositories()
      await expect(
        scratch.publishSnapshot(ROADMAP, {
          snapshotId: TARGET_SNAPSHOT_ID,
          expectedPublishedSnapshotId: null,
        }),
      ).resolves.toEqual({ status: "unconfirmed" })
    },
  )

  it("reads roadmaps once on 409 roadmap.publication_conflict and returns changed with fresh draftStatus, or roadmap-not-found if absent", async () => {
    const coLeadPublished = createTestRoadmapResponse({
      latestSnapshot: { id: scratchTestId("e5"), revision: 12 },
      publication: {
        snapshotId: scratchTestId("e5"),
        revision: 12,
        publishedAt: "2026-12-18T11:02:00Z",
      },
      hasUnpublishedChanges: false,
    })
    let listCalls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () =>
        errorEnvelope(409, "roadmap.publication_conflict"),
      ),
      http.get("/api/v1/tenants/dhcw/roadmaps", () => {
        listCalls += 1
        return HttpResponse.json({
          roadmaps: listCalls === 1 ? [coLeadPublished] : [],
        })
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: PRIOR_PUBLISHED_ID,
      }),
    ).resolves.toEqual({
      status: "changed",
      roadmap: toRoadmap(coLeadPublished),
    })

    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: PRIOR_PUBLISHED_ID,
      }),
    ).resolves.toEqual({ status: "roadmap-not-found" })
    expect(listCalls).toBe(2)
  })

  it("rethrows when the refresh read after 409 roadmap.publication_conflict fails", async () => {
    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () =>
        errorEnvelope(409, "roadmap.publication_conflict"),
      ),
      http.get("/api/v1/tenants/dhcw/roadmaps", () =>
        errorEnvelope(500, "request.internal_error"),
      ),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: null,
      }),
    ).rejects.toMatchObject({ status: 500 })
  })

  it("maps 409 roadmap.snapshot_unreadable and 404 request.not_found, and rethrows 403/401", async () => {
    const { scratch } = makeRepositories()

    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () =>
        errorEnvelope(409, "roadmap.snapshot_unreadable"),
      ),
    )
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: null,
      }),
    ).resolves.toEqual({ status: "snapshot-unreadable" })

    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () =>
        errorEnvelope(404, "request.not_found"),
      ),
    )
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: null,
      }),
    ).resolves.toEqual({ status: "roadmap-not-found" })

    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () =>
        errorEnvelope(403, "authz.forbidden"),
      ),
    )
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: null,
      }),
    ).rejects.toMatchObject({ kind: "forbidden" })

    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () =>
        errorEnvelope(401, "auth.unauthenticated"),
      ),
    )
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: null,
      }),
    ).rejects.toMatchObject({ kind: "unauthenticated" })
  })

  it.each([
    [
      "blank snapshotId",
      { snapshotId: "   ", expectedPublishedSnapshotId: null },
    ],
    [
      "blank expectedPublishedSnapshotId",
      { snapshotId: TARGET_SNAPSHOT_ID, expectedPublishedSnapshotId: "  " },
    ],
  ])("rejects %s before sending any HTTP request", async (_label, input) => {
    let calls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () => {
        calls += 1
        return HttpResponse.json(createTestRoadmapResponse())
      }),
    )

    const { scratch } = makeRepositories()
    await expect(scratch.publishSnapshot(ROADMAP, input)).rejects.toMatchObject(
      { kind: "unknown" },
    )
    expect(calls).toBe(0)
  })

  it("returns unconfirmed on a replayed 403 after a lost publishSnapshot answer", async () => {
    let calls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () => {
        calls += 1
        if (calls === 1) return HttpResponse.error()
        return errorEnvelope(403, "authz.forbidden")
      }),
    )

    const { scratch } = makeRepositories()
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: null,
      }),
    ).resolves.toEqual({ status: "unconfirmed" })
    expect(calls).toBe(2)
  })
})

describe("ApiRoadmapScratchRepository.unpublishRoadmap (STY-218 D5, D7)", () => {
  it("posts {} under one Idempotency-Key without touching scratch or tags and returns the fresh roadmap", async () => {
    const bodies: Record<string, unknown>[] = []
    let scratchPuts = 0
    let tagPosts = 0
    const response = createTestRoadmapResponse({
      publication: null,
      hasUnpublishedChanges: true,
    })
    server.use(
      http.put(SCRATCH_PATH, () => {
        scratchPuts += 1
        return HttpResponse.json({})
      }),
      http.post(TAGS_PATH, () => {
        tagPosts += 1
        return HttpResponse.json({})
      }),
      http.post(`${ROADMAP_PATH}/unpublish`, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(response)
      }),
    )

    const { scratch } = makeRepositories()
    await expect(scratch.unpublishRoadmap(ROADMAP)).resolves.toEqual({
      status: "unpublished",
      roadmap: toRoadmap(response),
      replayed: false,
    })
    expect(bodies).toStrictEqual([{}])
    expect(scratchPuts).toBe(0)
    expect(tagPosts).toBe(0)
  })

  it("replays once under identical key and treats a republished replay or replayed 403 as unconfirmed", async () => {
    const keys: (string | null)[] = []
    const unpublished = createTestRoadmapResponse({
      publication: null,
      hasUnpublishedChanges: true,
    })
    server.use(
      http.post(`${ROADMAP_PATH}/unpublish`, ({ request }) => {
        keys.push(request.headers.get("idempotency-key"))
        if (keys.length === 1) return HttpResponse.error()
        return HttpResponse.json(unpublished)
      }),
    )
    const { scratch } = makeRepositories()
    await expect(scratch.unpublishRoadmap(ROADMAP)).resolves.toEqual({
      status: "unpublished",
      roadmap: toRoadmap(unpublished),
      replayed: true,
    })
    expect(keys).toHaveLength(2)
    expect(keys[1]).toBe(keys[0])

    let calls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/unpublish`, () => {
        calls += 1
        if (calls === 1) return HttpResponse.error()
        return HttpResponse.json(
          createTestRoadmapResponse({
            publication: {
              snapshotId: scratchTestId("e8"),
              revision: 12,
              publishedAt: "2026-12-18T12:00:00Z",
            },
          }),
        )
      }),
    )
    await expect(scratch.unpublishRoadmap(ROADMAP)).resolves.toEqual({
      status: "unconfirmed",
    })

    calls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/unpublish`, () => {
        calls += 1
        if (calls === 1) return HttpResponse.error()
        return errorEnvelope(403, "authz.forbidden")
      }),
    )
    await expect(scratch.unpublishRoadmap(ROADMAP)).resolves.toEqual({
      status: "unconfirmed",
    })
    calls = 0
    server.use(
      http.post(`${ROADMAP_PATH}/publish`, () => {
        calls += 1
        if (calls === 1) return HttpResponse.error()
        return errorEnvelope(403, "authz.forbidden")
      }),
    )
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: scratchTestId("e8"),
        expectedPublishedSnapshotId: null,
      }),
    ).resolves.toEqual({
      status: "unconfirmed",
    })
  })

  it("maps 404 request.not_found and rethrows first-send 403/401", async () => {
    const { scratch } = makeRepositories()
    server.use(
      http.post(`${ROADMAP_PATH}/unpublish`, () =>
        errorEnvelope(404, "request.not_found"),
      ),
    )
    await expect(scratch.unpublishRoadmap(ROADMAP)).resolves.toEqual({
      status: "roadmap-not-found",
    })

    server.use(
      http.post(`${ROADMAP_PATH}/unpublish`, () =>
        errorEnvelope(403, "authz.forbidden"),
      ),
    )
    await expect(scratch.unpublishRoadmap(ROADMAP)).rejects.toMatchObject({
      kind: "forbidden",
    })

    server.use(
      http.post(`${ROADMAP_PATH}/unpublish`, () =>
        errorEnvelope(401, "auth.unauthenticated"),
      ),
    )
    await expect(scratch.unpublishRoadmap(ROADMAP)).rejects.toMatchObject({
      kind: "unauthenticated",
    })
  })
})

describe("ApiRoadmapScratchRepository.checkPrivateEdits (STY-218 S4, S8, D4)", () => {
  it("reports present, absent, unreadable, not-found and rethrows 401/403/network", async () => {
    const { scratch } = makeRepositories()

    server.use(
      http.get(SCRATCH_PATH, () => HttpResponse.json({ scratch: null })),
    )
    await expect(scratch.checkPrivateEdits(ROADMAP)).resolves.toEqual({
      status: "absent",
    })

    server.use(
      http.get(SCRATCH_PATH, () =>
        HttpResponse.json({
          scratch: createTestStoredScratchResponse({
            baseRevision: 7,
            expectedVersion: null,
            roadmap: {
              title: { base: "Old", value: "New" },
            },
          }),
        }),
      ),
    )
    await expect(scratch.checkPrivateEdits(ROADMAP)).resolves.toEqual({
      status: "present",
    })

    server.use(
      http.get(SCRATCH_PATH, () =>
        HttpResponse.json({
          scratch: createTestStoredScratchResponse({
            baseRevision: 7,
            expectedVersion: null,
            newTags: [
              {
                id: scratchTestId("99"),
                name: { en: "Pending tag", cy: null },
              },
            ],
          }),
        }),
      ),
    )
    await expect(scratch.checkPrivateEdits(ROADMAP)).resolves.toEqual({
      status: "present",
    })

    server.use(
      http.get(SCRATCH_PATH, () =>
        HttpResponse.json({
          scratch: createTestStoredScratchResponse({
            baseRevision: 7,
            expectedVersion: null,
          }),
        }),
      ),
    )
    await expect(scratch.checkPrivateEdits(ROADMAP)).resolves.toEqual({
      status: "absent",
    })

    server.use(
      http.get(SCRATCH_PATH, () => errorEnvelope(409, "scratch.unreadable")),
    )
    await expect(scratch.checkPrivateEdits(ROADMAP)).resolves.toEqual({
      status: "unreadable",
    })

    server.use(
      http.get(SCRATCH_PATH, () => errorEnvelope(404, "request.not_found")),
    )
    await expect(scratch.checkPrivateEdits(ROADMAP)).resolves.toEqual({
      status: "not-found",
    })

    server.use(
      http.get(SCRATCH_PATH, () => errorEnvelope(401, "auth.unauthenticated")),
    )
    await expect(scratch.checkPrivateEdits(ROADMAP)).rejects.toMatchObject({
      kind: "unauthenticated",
    })

    server.use(
      http.get(SCRATCH_PATH, () => errorEnvelope(403, "authz.forbidden")),
    )
    await expect(scratch.checkPrivateEdits(ROADMAP)).rejects.toMatchObject({
      kind: "forbidden",
    })
  })
})
