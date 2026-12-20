import { delay, HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import {
  answerAddRoadmap,
  answerGet,
  answerRoadmaps,
  createdRoadmap,
  FAMILIES,
  newRoadmap,
  PERSON_ID,
  refusal,
  repositoryFor,
  UUID,
  UUID7,
  type Sent,
} from "./testing/api-roadmap-harness"
import { errorEnvelope } from "./testing/error-envelope"
import { createTestRoadmapResponse } from "./testing/roadmap-response"

const roadmap = createTestRoadmap("producta", "Product A roadmap")

const response = createTestRoadmapResponse()
const ROADMAP_ID = response.id
const FAMILY_ID = response.family?.id ?? null
const CATEGORY_ID = response.category?.id ?? null

// Each method's own mapping, outcomes and retries are held across the
// `api-roadmap-repository*.test.ts` suites. What the shared seams do is held once on
// them: a refusal's, a lost request's and a cancelled call's error and the path guard on
// `createApiHttpClient` (`api-http-client.test.ts`), each code's kind on `toApiError`
// (`api-error.test.ts`), the replay on `sendReplayingOnce` (`send-replaying-once.test.ts`),
// and the settling of a lost write and the input checks in `new-roadmap.test.ts` and
// `family-changes.test.ts`. A method keeps one test of each it is wired to: an answer
// outside its own contract, its cancellation, and a write's failure, sent once.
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

describe("ApiRoadmapRepository.addRoadmap (STY-129 S1)", () => {
  it("POSTs the checked input under a new UUIDv7 id and idempotency key, as the signed-in person", async () => {
    const sent = answerAddRoadmap((each) =>
      HttpResponse.json(createdRoadmap(each), { status: 201 }),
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
    const sent = answerAddRoadmap((each) =>
      HttpResponse.json(createdRoadmap(each), { status: 201 }),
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
    answerAddRoadmap((each) =>
      HttpResponse.json(createdRoadmap(each), { status: 201 }),
    )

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
    answerAddRoadmap(() => refusal("roadmap.short_name_taken"))

    await expect(repositoryFor().addRoadmap(newRoadmap())).resolves.toEqual({
      status: "short-name-taken",
    })
  })

  it.each([[["familyId"]], [["categoryId"]], [["familyId", "categoryId"]]])(
    "is choice-not-listed for the fields the API names: %j",
    async (fields) => {
      answerAddRoadmap(() =>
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
      answerAddRoadmap(() => refusal("roadmap.choice_not_listed", params))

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
      () => errorEnvelope(500, "server.internal_error"),
      { kind: "unknown", status: 500 },
    ],
    [
      "an answer outside the contract",
      () => HttpResponse.json({ slug: "x" }, { status: 201 }),
      { kind: "invalid-response", retryable: false },
    ],
  ])("rejects %s, sending it once", async (_name, answer, expected) => {
    const sent = answerAddRoadmap(answer)

    const error: unknown = await repositoryFor()
      .addRoadmap(newRoadmap())
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject(expected)
    expect(sent).toHaveLength(1)
  })

  it("throws for input checkNewRoadmapInput refuses, sending nothing", async () => {
    const sent = answerAddRoadmap(() => HttpResponse.json({}, { status: 201 }))

    const error: unknown = await repositoryFor()
      .addRoadmap(newRoadmap({ title: " " }))
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })

  it("rejects with the abort reason once cancelled before it is sent, sending nothing", async () => {
    const sent = answerAddRoadmap(() => HttpResponse.json({}, { status: 201 }))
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
    answerAddRoadmap((each) => {
      // Cancelled while the write is on its way.
      controller.abort()
      return HttpResponse.json(createdRoadmap(each), { status: 201 })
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
    const sent = answerAddRoadmap(() => HttpResponse.error())
    const reads = answerGet("/api/v1/tenants/dhcw/roadmaps", () => {
      const [each] = sent
      return each ? listed(each) : HttpResponse.error()
    })
    return { sent, reads }
  }

  it("is added, as listed, when the roadmaps read again hold its id", async () => {
    const { sent, reads } = loseAnswer((each) =>
      HttpResponse.json({ roadmaps: [response, createdRoadmap(each)] }),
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
          createdRoadmap(each, {
            id: "0193a1b2-0000-7000-8000-0000000000ff",
          }),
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
    const { sent } = loseAnswer(() => errorEnvelope(503, "service.unavailable"))

    await expect(repositoryFor().addRoadmap(newRoadmap())).resolves.toEqual({
      status: "unconfirmed",
    })
    expect(sent).toHaveLength(1)
  })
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
    answerRoadmaps(() => errorEnvelope(403, "authz.forbidden"))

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
