import type { RoadmapResponse } from "@roadmaps/api-types"
import { delay, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { AppError } from "@/lib/errors"

import { createRoadmapItemsRevisionStore } from "./roadmap-items-revisions"
import {
  answerAddRoadmap,
  answerGet,
  answerRoadmaps,
  createdRoadmap,
  newRoadmap,
  repositoryFor,
  UUID7,
} from "./testing/api-roadmap-harness"
import { errorEnvelope } from "./testing/error-envelope"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import { createTestRoadmapResponse } from "./testing/roadmap-response"

const response = createTestRoadmapResponse()
const ROADMAP_ID = response.id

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
    answerAddRoadmap((each) =>
      HttpResponse.json(createdRoadmap(each), { status: 201 }),
    )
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
    answerRoadmaps(() => errorEnvelope(403, "authz.forbidden"))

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
