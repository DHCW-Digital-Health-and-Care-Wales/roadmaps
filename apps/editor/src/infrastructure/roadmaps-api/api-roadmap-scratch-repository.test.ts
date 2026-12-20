import type {
  PutRoadmapScratchRequest,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it } from "vitest"

import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import type { ApiRoadmapScratchRepository } from "./api-roadmap-scratch-repository"
import {
  makeScratchRepositories,
  RESOLVED_CARERS,
  ROADMAP,
  ROADMAP_RESPONSE,
  ROADMAP_UUID,
  SAMPLE_CHANGES,
  SCRATCH_PATH,
} from "./testing/api-scratch-harness"
import { errorEnvelope } from "./testing/error-envelope"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import { createTestStoredScratchResponse } from "./testing/roadmap-scratch-response"
import {
  BOOKING,
  BOOKING_ID,
  BOOKING_RESPONSE,
  scratchTestId,
  simulateServerStore,
  TENANT_TAGS,
  UPDATED_AT_1,
  UPDATED_AT_2,
  VERSION_1,
  VERSION_2,
  WEARABLES_ID,
} from "./testing/scratch-fixtures"
import { toRoadmapItem } from "./to-roadmap-item"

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
    const { scratch, roadmaps } = makeScratchRepositories()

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

    const { scratch } = makeScratchRepositories()
    await expect(scratch.readScratch(ROADMAP, [BOOKING])).resolves.toEqual({
      status: "absent",
    })
  })

  it("returns unreadable on 409 scratch.unreadable", async () => {
    server.use(
      http.get(SCRATCH_PATH, () => errorEnvelope(409, "scratch.unreadable")),
    )

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
    await expect(scratch.readScratch(ROADMAP, [BOOKING])).rejects.toMatchObject(
      { kind: "invalid-response", retryable: false },
    )
  })

  it("returns not-found on 404 request.not_found", async () => {
    server.use(
      http.get(SCRATCH_PATH, () => errorEnvelope(404, "request.not_found")),
    )

    const { scratch } = makeScratchRepositories()
    await expect(scratch.readScratch(ROADMAP, [BOOKING])).resolves.toEqual({
      status: "not-found",
    })
  })

  it("forwards the abort signal on read cancellation", async () => {
    const reason = new DOMException("Cancelled", "AbortError")
    const { scratch } = makeScratchRepositories()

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

    const { scratch } = makeScratchRepositories("cwm aur/x")
    await scratch.readScratch({ itemsLocation: "a/b" }, [])

    expect(paths).toEqual([
      "/api/v1/tenants/cwm%20aur%2Fx/roadmaps/a%2Fb/scratch",
    ])
  })
})

describe("ApiRoadmapScratchRepository.checkPrivateEdits (STY-218 S4, S8, D4)", () => {
  it("reports present, absent, unreadable, not-found and rethrows 401/403/network", async () => {
    const { scratch } = makeScratchRepositories()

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

    const { scratch } = makeScratchRepositories()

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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

      const { scratch } = makeScratchRepositories()
      await expect(call(scratch)).rejects.toMatchObject({ kind })
    },
  )
})
