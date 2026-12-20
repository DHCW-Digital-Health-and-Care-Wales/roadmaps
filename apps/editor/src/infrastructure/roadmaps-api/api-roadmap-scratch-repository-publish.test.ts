import type { PublishRoadmapRequest } from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it } from "vitest"

import { server } from "@/test/msw-server"

import {
  makeScratchRepositories,
  ROADMAP,
  ROADMAP_PATH,
  SCRATCH_PATH,
  TAGS_PATH,
} from "./testing/api-scratch-harness"
import { errorEnvelope } from "./testing/error-envelope"
import { createTestRoadmapResponse } from "./testing/roadmap-response"
import { scratchTestId } from "./testing/scratch-fixtures"
import { toRoadmap } from "./to-roadmap"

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

      const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

      const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
    await expect(
      scratch.publishSnapshot(ROADMAP, {
        snapshotId: TARGET_SNAPSHOT_ID,
        expectedPublishedSnapshotId: null,
      }),
    ).rejects.toMatchObject({ status: 500 })
  })

  it("maps 409 roadmap.snapshot_unreadable and 404 request.not_found, and rethrows 403/401", async () => {
    const { scratch } = makeScratchRepositories()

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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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
    const { scratch } = makeScratchRepositories()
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
  })

  it("maps 404 request.not_found and rethrows first-send 403/401", async () => {
    const { scratch } = makeScratchRepositories()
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
