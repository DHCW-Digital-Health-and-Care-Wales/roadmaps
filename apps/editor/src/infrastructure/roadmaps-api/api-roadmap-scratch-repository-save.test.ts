import type {
  MatchOrAddTagRequest,
  SaveAndPublishRoadmapRequest,
} from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it } from "vitest"

import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import {
  makeScratchRepositories,
  RESOLVED_CARERS,
  ROADMAP,
  ROADMAP_PATH,
  SAMPLE_CHANGES,
  TAGS_PATH,
} from "./testing/api-scratch-harness"
import { errorEnvelope } from "./testing/error-envelope"
import { createTestRoadmapResponse } from "./testing/roadmap-response"
import {
  BOOKING_ID,
  scratchTestId,
  VERSION_1,
  VERSION_2,
} from "./testing/scratch-fixtures"
import { toRoadmap } from "./to-roadmap"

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

    const { scratch } = makeScratchRepositories()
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

  it("carries on past each refused tag, naming the retired and the over-limit ones beside every tag resolved (CHO-082 S2)", async () => {
    const activeId = scratchTestId("83")
    const refusals = {
      "Retired tag": "tag.retired",
      "One too many": "tag.limit_reached",
      "Another too many": "tag.limit_reached",
    } as const
    server.use(
      http.post(TAGS_PATH, async ({ request }) => {
        const body = (await request.json()) as MatchOrAddTagRequest
        if (body.name.en in refusals) {
          const name = body.name.en as keyof typeof refusals
          return errorEnvelope(409, refusals[name])
        }
        return HttpResponse.json({
          id: body.id,
          name: { en: body.name.en, cy: null },
        })
      }),
    )

    const { scratch } = makeScratchRepositories()
    await expect(
      scratch.resolveTags([
        { id: null, en: "One too many" },
        { id: null, en: "Retired tag" },
        { id: null, en: "Another too many" },
        { id: activeId, en: "Active tag" },
      ]),
    ).resolves.toEqual({
      status: "refused",
      retired: [{ en: "Retired tag", cy: "" }],
      overLimit: [
        { en: "One too many", cy: "" },
        { en: "Another too many", cy: "" },
      ],
      resolved: [
        {
          requestedId: activeId,
          requestedEn: "Active tag",
          tag: { id: activeId, en: "Active tag", cy: "" },
        },
      ],
    })
  })

  it.each([
    ["a blank tag name", "   "],
    ["a tag name with a character that cannot be seen", "Val\u200bid"],
  ])("rejects %s before sending any POST /tags request", async (_case, en) => {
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

    const { scratch } = makeScratchRepositories()
    await expect(
      scratch.resolveTags([
        { id: scratchTestId("86"), en: "Valid" },
        { id: scratchTestId("87"), en },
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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
    const { scratch } = makeScratchRepositories()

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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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
    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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
        items: [
          {
            itemId: BOOKING_ID,
            title: { en: " Book appointments ", cy: "Trefnu apwyntiadau" },
            tags: [{ en: "Wheelchair users", cy: "" }],
            organisationIds: [],
          },
        ],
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
      const { roadmaps, scratch } = makeScratchRepositories()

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

      const { scratch } = makeScratchRepositories()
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
    ["save-draft", "save", 403, "authz.forbidden"],
    ["save-draft", "save", 404, "request.not_found"],
    ["save-and-publish", "save-and-publish", 403, "authz.forbidden"],
    ["save-and-publish", "save-and-publish", 404, "request.not_found"],
  ] as const)(
    "returns unconfirmed when a lost %s answer (POST …/%s) replays into %i %s (STY-217, CHO-143 S1)",
    async (mode, route, status, code) => {
      let calls = 0
      server.use(
        http.post(`${ROADMAP_PATH}/${route}`, () => {
          calls += 1
          if (calls === 1) return HttpResponse.error()
          return errorEnvelope(status, code)
        }),
      )

      const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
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

    const { scratch } = makeScratchRepositories()
    await expect(
      scratch.saveDraft(ROADMAP, {
        scratchVersion: "   ",
        changes: SAMPLE_CHANGES,
      }),
    ).rejects.toMatchObject({ kind: "unknown" })
    expect(calls).toBe(0)
  })
})
