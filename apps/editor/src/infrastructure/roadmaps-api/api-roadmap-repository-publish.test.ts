import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type {
  PutRoadmapScratchRequest,
  RoadmapItemResponse,
} from "@roadmaps/api-types"

import type { PublishedStateOutcome } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type ItemChanges,
  type ItemRemoval,
  markedUpdated,
  NO_CHANGES,
  type NewItem,
  type PlacementOrder,
  type PublishOutcome,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiRoadmapRepository } from "./api-roadmap-repository"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"
import { createTestRoadmapResponse } from "./testing/roadmap-response"
import { toRoadmapItem } from "./to-roadmap-item"

// STY-149 S2 and STY-150 S1: a roadmap's pending changes saved on the API, as `POST /tags`
// for each tag typed new, the caller's scratch (`PUT …/scratch`) and its save: published
// as the roadmap is (`POST …/save`), or with it ("Save and publish",
// `POST …/save-and-publish`). The pipeline they share, its refusals and its replay
// included, is held once, on `publishRoadmapChanges`; `setRoadmapPublished` keeps a test
// of its route's wiring and of each outcome of its own. The replay's own rules are
// `sendReplayingOnce`'s (`send-replaying-once.test.ts`).

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const response = createTestRoadmapResponse()
const ROADMAP_ID = response.id
const ROADMAP_PATH = `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_ID}`
const FAMILY_ID = response.family?.id ?? expect.fail("no family")
const NEW_FAMILY = "0190f1c2-0000-7000-8000-0000000000f1"
const OTHER_FAMILY = "0190f1c2-0000-7000-8000-0000000000f2"

const id = (suffix: string) => `0190f1c2-0000-7000-8000-0000000000${suffix}`
const PATIENTS = id("01")
/** A tag retired from the tenant's list, which an item keeps. */
const PAPER_FORMS = id("02")
const CARERS = id("03")
const ORG_1 = id("11")
const ORG_2 = id("12")
const ORG_3 = id("13")
const NEW_ITEM = id("99")

const BOOKING_RESPONSE = createTestRoadmapItemResponse({
  id: id("a1"),
  placement: "now",
  title: { en: "Book GP appointments", cy: "Trefnu apwyntiadau" },
  description: { en: "See and book", cy: "Gweld a threfnu" },
  tags: [
    { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
    { id: PAPER_FORMS, name: { en: "Paper forms", cy: "Ffurflenni papur" } },
  ],
  organisationIds: [ORG_1],
  details: { en: "Choose a time\n- Morning", cy: null },
})
const PROXY_RESPONSE = createTestRoadmapItemResponse({
  id: id("a2"),
  placement: "next",
  position: 0,
  title: { en: "Proxy access", cy: null },
  tags: [{ id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } }],
})
const WEARABLES_RESPONSE = createTestRoadmapItemResponse({
  id: id("a3"),
  placement: "later",
  position: 0,
  title: { en: "Wearables", cy: null },
  phase: { en: "Alpha", cy: null },
  details: { en: "Steps\n- Heart rate", cy: "Camau" },
})
const BOOKING = toRoadmapItem(BOOKING_RESPONSE)
const PROXY = toRoadmapItem(PROXY_RESPONSE)
const WEARABLES = toRoadmapItem(WEARABLES_RESPONSE)

const BOOKING_EDIT: ItemChanges = {
  item: BOOKING,
  position: 0,
  fields: {
    title: { base: "Book GP appointments", value: " Book appointments " },
    description: { base: "See and book", value: "" },
    placement: { base: "now", value: "next" },
    // Paper forms kept, though retired; Carers is another item's; Wheelchair users new.
    tags: {
      base: "Patients, Paper forms",
      value: "Paper forms, Carers, Wheelchair users",
    },
    organisationIds: { base: ORG_1, value: [ORG_2, ORG_1].join(",") },
    details: {
      base: "Choose a time\n- Morning",
      value: "Choose a time\n- Morning\n-- Early",
    },
  },
}
const PROXY_EDIT: ItemChanges = {
  item: PROXY,
  position: 1,
  fields: { phase: { base: "", value: "Beta" } },
}
/** An edit beneath a removal, which is not sent (STY-049 D5). */
const WEARABLES_EDIT: ItemChanges = {
  item: WEARABLES,
  position: 2,
  fields: { title: { base: "Wearables", value: "Wearable devices" } },
}
const WEARABLES_REMOVAL: ItemRemoval = { item: WEARABLES, position: 2 }
const VIDEO_CALLS: NewItem = {
  id: NEW_ITEM,
  values: {
    title: "Video calls",
    description: "",
    expectedOutcome: "",
    phase: "",
    placement: "next",
    tags: "Carers",
    organisationIds: "",
    details: "- Clinics",
  },
}

const NEXT_ORDER: PlacementOrder = {
  placement: "next",
  base: [{ id: PROXY_RESPONSE.id }],
  items: [
    { id: NEW_ITEM },
    { id: PROXY_RESPONSE.id },
    { id: BOOKING_RESPONSE.id },
  ],
}

/** A change to every kind of thing a roadmap holds, as its page makes them. */
const CHANGES: RoadmapChanges = markedUpdated(
  {
    roadmap: {
      title: { base: "NHS Wales App", value: " NHS App " },
      statusLabel: { base: "Live", value: "" },
      familyId: { base: FAMILY_ID, value: NEW_FAMILY },
    },
    items: [BOOKING_EDIT, PROXY_EDIT, WEARABLES_EDIT],
    newItems: [VIDEO_CALLS],
    orders: [NEXT_ORDER],
    removals: [WEARABLES_REMOVAL],
  },
  "2026-12-07",
)

/** The scratch `CHANGES` is written as, the tag typed new added as `wheelchairUsers`. */
function scratchOf(wheelchairUsers: string): PutRoadmapScratchRequest {
  return {
    baseRevision: 7,
    expectedVersion: null,
    roadmap: {
      title: { base: "NHS Wales App", value: "NHS App" },
      statusLabel: { base: "Live", value: null },
      familyId: { base: FAMILY_ID, value: NEW_FAMILY },
      lastUpdated: { base: null, value: "2026-12-07", overwrite: true },
    },
    items: [
      {
        itemId: BOOKING_RESPONSE.id,
        fields: {
          title: { base: "Book GP appointments", value: "Book appointments" },
          description: { base: "See and book", value: null },
          placement: { base: "now", value: "next" },
          tagIds: {
            base: [PATIENTS, PAPER_FORMS],
            value: [PAPER_FORMS, CARERS, wheelchairUsers],
          },
          organisationIds: { base: [ORG_1], value: [ORG_1, ORG_2] },
          details: {
            base: "Choose a time\n- Morning",
            value: "Choose a time\n- Morning\n-- Early",
          },
        },
      },
      {
        itemId: PROXY_RESPONSE.id,
        fields: { phase: { base: null, value: "Beta" } },
      },
    ],
    newItems: [
      {
        id: NEW_ITEM,
        title: "Video calls",
        placement: "next",
        description: null,
        expectedOutcome: null,
        phase: null,
        details: "Clinics",
        tagIds: [CARERS],
        organisationIds: [],
      },
    ],
    orders: [
      {
        placement: "next",
        base: [PROXY_RESPONSE.id],
        items: [NEW_ITEM, PROXY_RESPONSE.id, BOOKING_RESPONSE.id],
      },
    ],
    removals: [
      {
        itemId: WEARABLES_RESPONSE.id,
        baseline: {
          placement: "later",
          title: { en: "Wearables", cy: null },
          description: null,
          expectedOutcome: null,
          phase: { en: "Alpha", cy: null },
          details: { en: "Steps\n- Heart rate", cy: "Camau" },
          tagIds: [],
          organisationIds: [],
        },
      },
    ],
  }
}

interface Sent {
  readonly method: string
  readonly path: string
  readonly headers: Headers
  readonly body: unknown
}

type Answer = (sent: Sent, call: number) => Response | Promise<Response>

/** A refusal in the API's envelope. */
function refusal(status: number, code: string, params = {}): Response {
  return HttpResponse.json({ detail: "d", code, params }, { status })
}

/** Tags by name: Carers is the tenant's; any other name is added under its request's ID. */
const matchOrAdd: Answer = ({ body }) => {
  const { id: requested, name } = body as { id: string; name: { en: string } }
  return name.en === "Carers"
    ? HttpResponse.json({
        id: CARERS,
        name: { en: "Carers", cy: "Gofalwyr" },
      })
    : HttpResponse.json(
        { id: requested, name: { en: name.en, cy: null } },
        { status: 201 },
      )
}

const discarded: Answer = () => HttpResponse.json({ status: "ok" })

const written: Answer = () =>
  HttpResponse.json({
    version: crypto.randomUUID(),
    updatedAt: "2026-12-07T10:00:00Z",
  })

const saved: Answer = () => HttpResponse.json(response)

/**
 * Serves the tenant's roadmaps and the roadmap's items at revision 7, and answers each
 * tag, scratch discard/write and save write as given, either save alike, recording every
 * write in the order sent.
 */
function serve({
  tags = matchOrAdd,
  discard = discarded,
  scratch = written,
  save = saved,
}: {
  tags?: Answer
  discard?: Answer
  scratch?: Answer
  save?: Answer
} = {}) {
  const writes: Sent[] = []
  const reads: string[] = []
  const record =
    (answer: Answer) =>
    async ({ request }: { request: Request }) => {
      const sent: Sent = {
        method: request.method,
        path: new URL(request.url).pathname,
        headers: request.headers,
        body: request.method === "DELETE" ? undefined : await request.json(),
      }
      writes.push(sent)
      const call = writes.filter(
        ({ method, path }) => method === sent.method && path === sent.path,
      ).length
      return answer(sent, call)
    }
  server.use(
    http.get("/api/v1/tenants/dhcw/roadmaps", () => {
      reads.push("roadmaps")
      return HttpResponse.json({ roadmaps: [response] })
    }),
    http.get(`${ROADMAP_PATH}/items`, () => {
      reads.push("items")
      return HttpResponse.json({
        items: [BOOKING_RESPONSE, PROXY_RESPONSE, WEARABLES_RESPONSE],
        revision: 7,
      })
    }),
    http.post("/api/v1/tenants/dhcw/tags", record(tags)),
    http.delete(`${ROADMAP_PATH}/scratch`, record(discard)),
    http.put(`${ROADMAP_PATH}/scratch`, record(scratch)),
    http.post(`${ROADMAP_PATH}/save`, record(save)),
    http.post(`${ROADMAP_PATH}/save-and-publish`, record(save)),
  )
  const scratchMethod = { discard: "DELETE", scratch: "PUT" } as const
  const sentTo = (target: "tags" | "discard" | "scratch" | SaveRoute) =>
    target === "discard" || target === "scratch"
      ? writes.filter(
          (each) =>
            each.method === scratchMethod[target] &&
            each.path.endsWith("/scratch"),
        )
      : writes.filter((each) => each.path.endsWith(`/${target}`))
  return { writes, reads, sentTo }
}

function repositoryFor() {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiRoadmapRepository({ http: client, tenantSlug: "dhcw" })
}

type SaveRoute = "save" | "save-and-publish"

/** A write that saves a roadmap's changes, as a test sends it. */
interface SaveWrite {
  /** The route that saves the scratch. */
  route: SaveRoute
  /** What its save sends beside the scratch's version. */
  body: Record<string, unknown>
  /** Sends `changes` to the roadmap with the slug `roadmapId`. */
  send: (
    repository: ApiRoadmapRepository,
    roadmapId: string,
    changes: RoadmapChanges,
    options?: RepositoryReadOptions,
  ) => Promise<PublishOutcome | PublishedStateOutcome>
  /** What it comes to once its save answers. */
  done: PublishOutcome | PublishedStateOutcome
}

/** The roadmap with the slug `roadmapId`, as its page loaded it, not published. */
function loadedAs(roadmapId: string): Roadmap {
  return {
    ...createTestRoadmap(roadmapId, "NHS Wales App"),
    itemsLocation: ROADMAP_ID,
    published: false,
  }
}

/** "Publish changes": the changes alone, republishing a roadmap that is published. */
const PUBLISH_CHANGES: SaveWrite = {
  route: "save",
  body: { republishIfPublished: true },
  send: (repository, roadmapId, changes, options) =>
    repository.publishRoadmapChanges(roadmapId, changes, options),
  done: { status: "published", public: true },
}

/** "Save and publish": the changes and the roadmap published, together. */
const SAVE_AND_PUBLISH: SaveWrite = {
  route: "save-and-publish",
  body: {},
  send: (repository, roadmapId, changes, options) =>
    repository.setRoadmapPublished(
      loadedAs(roadmapId),
      { published: true, changes },
      options,
    ),
  done: { status: "set" },
}

/** Sends `changes` to the roadmap by `save`, its items read first as its page reads them. */
async function send(
  save: SaveWrite,
  changes: RoadmapChanges = CHANGES,
): Promise<PublishOutcome | PublishedStateOutcome> {
  const repository = repositoryFor()
  await repository.listRoadmapItems("nhs-wales-app")
  return save.send(repository, "nhs-wales-app", changes)
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => expect.fail("expected the promise to reject"),
    (reason: unknown) => reason,
  )
}

const keyOf = ({ headers }: Sent) => headers.get("Idempotency-Key")

describe("ApiRoadmapRepository.publishRoadmapChanges (STY-149 S2)", () => {
  const save = PUBLISH_CHANGES

  it("adds each tag typed new, writes the scratch at the revision its items were read at, then saves it", async () => {
    const { writes, reads, sentTo } = serve()

    await expect(send(save)).resolves.toEqual(save.done)

    expect(writes.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "POST /api/v1/tenants/dhcw/tags",
      "POST /api/v1/tenants/dhcw/tags",
      `DELETE ${ROADMAP_PATH}/scratch`,
      `PUT ${ROADMAP_PATH}/scratch`,
      `POST ${ROADMAP_PATH}/${save.route}`,
    ])
    // Read once, by the page; nothing read again to publish.
    expect(reads).toEqual(["roadmaps", "items"])
    const [carers, wheelchairUsers] = sentTo("tags")
    expect(carers?.body).toEqual({
      id: expect.stringMatching(UUID7) as unknown,
      name: { en: "Carers", cy: null },
    })
    const added = (wheelchairUsers?.body as { id: string }).id
    expect(wheelchairUsers?.body).toEqual({
      id: expect.stringMatching(UUID7) as unknown,
      name: { en: "Wheelchair users", cy: null },
    })
    expect(keyOf(carers ?? expect.fail())).toMatch(UUID)
    expect(keyOf(wheelchairUsers ?? expect.fail())).not.toBe(
      keyOf(carers ?? expect.fail()),
    )
    const [discardSent] = sentTo("discard")
    expect(discardSent?.headers.get("Idempotency-Key")).toBeNull()
    const [scratch] = sentTo("scratch")
    expect(scratch?.body).toEqual(scratchOf(added))
    expect(scratch?.headers.get("Idempotency-Key")).toBeNull()
    const [saveSent] = sentTo(save.route)
    expect(saveSent?.body).toEqual({
      scratchVersion: expect.stringMatching(UUID) as unknown,
      ...save.body,
    })
    expect(keyOf(saveSent ?? expect.fail())).toMatch(UUID)
    for (const write of writes) {
      expect(write.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
    }
  })

  it("sends no tag an item already holds, a retired one included, to be added", async () => {
    const { sentTo } = serve()

    await send(save, { ...NO_CHANGES, items: [BOOKING_EDIT] })

    expect(sentTo("tags").map(({ body }) => body)).toEqual([
      {
        id: expect.stringMatching(UUID7) as unknown,
        name: { en: "Carers", cy: null },
      },
      {
        id: expect.stringMatching(UUID7) as unknown,
        name: { en: "Wheelchair users", cy: null },
      },
    ])
  })

  it("names the save's scratch by the version its write answered", async () => {
    const version = "0190f1c2-0000-7000-8000-00000000beef"
    const { sentTo } = serve({
      scratch: () =>
        HttpResponse.json({ version, updatedAt: "2026-12-07T10:00:00Z" }),
    })

    await send(save)

    expect(sentTo(save.route)[0]?.body).toMatchObject({
      scratchVersion: version,
    })
  })

  it("reads the roadmap's items for their revision when none were read before", async () => {
    const { reads, sentTo } = serve()

    await save.send(repositoryFor(), "nhs-wales-app", CHANGES)

    expect(reads).toEqual(["roadmaps", "items"])
    expect(sentTo("scratch")[0]?.body).toMatchObject({ baseRevision: 7 })
  })

  it("sends nothing for a change whose value is its base, and no edit beneath a removal", async () => {
    const { sentTo } = serve()

    await send(save, {
      ...NO_CHANGES,
      roadmap: { title: { base: "NHS Wales App", value: "NHS Wales App " } },
      items: [
        { ...PROXY_EDIT, fields: { phase: { base: "", value: "  " } } },
        WEARABLES_EDIT,
      ],
      removals: [WEARABLES_REMOVAL],
    })

    const [scratch] = sentTo("scratch")
    expect(scratch?.body).toMatchObject({ items: [] })
    expect((scratch?.body as PutRoadmapScratchRequest).roadmap).toEqual({})
  })

  it("sends Last updated marked today alone, adding no tag", async () => {
    const { sentTo } = serve()

    await expect(
      send(save, markedUpdated(NO_CHANGES, "2026-12-07")),
    ).resolves.toEqual(save.done)

    expect(sentTo("tags")).toEqual([])
    expect(sentTo("scratch")[0]?.body).toEqual({
      baseRevision: 7,
      expectedVersion: null,
      roadmap: {
        lastUpdated: { base: null, value: "2026-12-07", overwrite: true },
      },
      items: [],
      newItems: [],
      orders: [],
      removals: [],
    })
    expect(sentTo(save.route)).toHaveLength(1)
  })

  it("is roadmap-not-found when the tenant no longer lists the roadmap, writing nothing", async () => {
    const { writes } = serve()

    await expect(
      save.send(repositoryFor(), "retired-roadmap", CHANGES),
    ).resolves.toEqual({ status: "roadmap-not-found" })
    expect(writes).toEqual([])
  })

  it.each([
    ["its discard", { discard: () => refusal(404, "request.not_found") }],
    ["its scratch", { scratch: () => refusal(404, "request.not_found") }],
    ["its save", { save: () => refusal(404, "request.not_found") }],
  ])(
    "is roadmap-not-found when the API finds no roadmap to write %s to, unknown or retired",
    async (_name, answers) => {
      serve(answers)

      await expect(send(save)).resolves.toEqual({
        status: "roadmap-not-found",
      })
    },
  )

  it("rejects with the abort reason once cancelled before it starts, sending nothing", async () => {
    const { writes, reads } = serve()
    const reason = new DOMException("Cancelled", "AbortError")

    await expect(
      save.send(repositoryFor(), "nhs-wales-app", CHANGES, {
        signal: AbortSignal.abort(reason),
      }),
    ).rejects.toBe(reason)
    expect(reads).toEqual([])
    expect(writes).toEqual([])
  })

  it("waits for the save's answer once a write is sent, however it is cancelled", async () => {
    const controller = new AbortController()
    serve({
      tags: (sent, call) => {
        // Cancelled while the first write is on its way.
        controller.abort()
        return matchOrAdd(sent, call)
      },
    })
    const repository = repositoryFor()
    await repository.listRoadmapItems("nhs-wales-app")

    await expect(
      save.send(repository, "nhs-wales-app", CHANGES, {
        signal: controller.signal,
      }),
    ).resolves.toEqual(save.done)
  })

  it("rejects the discard's refusal of the caller's right as forbidden, writing no scratch", async () => {
    const { sentTo } = serve({
      discard: () => refusal(403, "authz.forbidden"),
    })

    const error = await rejectionOf(send(save))

    expect(error).toMatchObject({ kind: "forbidden", retryable: false })
    expect(sentTo("discard")).toHaveLength(1)
    expect(sentTo("scratch")).toEqual([])
    expect(sentTo(save.route)).toEqual([])
  })

  it("rejects the save's refusal of the caller's right as forbidden, which keeps the changes (D4)", async () => {
    serve({ save: () => refusal(403, "authz.forbidden") })

    const error = await rejectionOf(send(save))

    expect(error).toMatchObject({ kind: "forbidden", retryable: false })
  })
})

describe("ApiRoadmapRepository.publishRoadmapChanges, a tag typed new (STY-149 S2)", () => {
  const save = PUBLISH_CHANGES

  it("is not-listed, naming each tag typed that a retired tag holds, and writes no scratch", async () => {
    const { sentTo } = serve({
      tags: (sent, call) =>
        (sent.body as { name: { en: string } }).name.en === "Wheelchair users"
          ? refusal(409, "tag.retired")
          : matchOrAdd(sent, call),
    })

    await expect(send(save)).resolves.toEqual({
      status: "not-listed",
      unlisted: {
        fields: [],
        tags: [{ en: "Wheelchair users", cy: "" }],
        organisationIds: [],
      },
    } satisfies PublishOutcome)
    expect(sentTo("tags")).toHaveLength(2)
    expect(sentTo("scratch")).toEqual([])
    expect(sentTo(save.route)).toEqual([])
  })

  it("rejects a tag whose answer is lost as a network failure, writing no scratch", async () => {
    const { sentTo } = serve({ tags: () => HttpResponse.error() })

    const error = await rejectionOf(send(save))

    expect(error).toMatchObject({ kind: "network" })
    expect(sentTo("tags")).toHaveLength(1)
    expect(sentTo("scratch")).toEqual([])
  })

  it("rejects a discard whose answer is lost as a network failure, writing no scratch", async () => {
    const { sentTo } = serve({ discard: () => HttpResponse.error() })

    const error = await rejectionOf(send(save))

    expect(error).toMatchObject({ kind: "network" })
    expect(sentTo("discard")).toHaveLength(1)
    expect(sentTo("scratch")).toEqual([])
    expect(sentTo(save.route)).toEqual([])
  })

  it("rejects a scratch whose answer is lost as a network failure, saving nothing", async () => {
    const { sentTo } = serve({ scratch: () => HttpResponse.error() })

    const error = await rejectionOf(send(save))

    expect(error).toMatchObject({ kind: "network" })
    expect(sentTo("scratch")).toHaveLength(1)
    expect(sentTo(save.route)).toEqual([])
  })
})

/** A conflict on every kind of thing `CHANGES` sends, as the draft holds each now. */
const CONFLICT = {
  roadmapConflicts: [
    { field: "familyId", current: OTHER_FAMILY },
    { field: "title", current: "Their title" },
  ],
  itemConflicts: [
    { itemId: PROXY_RESPONSE.id, field: "phase", current: null },
    {
      itemId: BOOKING_RESPONSE.id,
      field: "details",
      current: "Choose a time\n- Evening",
    },
    {
      itemId: BOOKING_RESPONSE.id,
      field: "tagIds",
      current: [
        { id: CARERS, name: { en: "Carers", cy: "Gofalwyr" } },
        { id: PATIENTS, name: { en: "Patients", cy: "Cleifion" } },
      ],
    },
    {
      itemId: BOOKING_RESPONSE.id,
      field: "organisationIds",
      current: [ORG_3, ORG_1],
    },
  ],
  orderConflicts: [
    {
      placement: "next",
      current: [
        { itemId: PROXY_RESPONSE.id, title: { en: "Proxy access", cy: null } },
        {
          itemId: BOOKING_RESPONSE.id,
          title: { en: "Book GP appointments", cy: null },
        },
      ],
    },
  ],
  removalConflicts: [
    {
      itemId: WEARABLES_RESPONSE.id,
      current: {
        ...WEARABLES_RESPONSE,
        phase: { en: "Beta", cy: null },
      } satisfies RoadmapItemResponse,
    },
  ],
  missingItemIds: [],
}

describe("ApiRoadmapRepository.publishRoadmapChanges, refused (STY-149 S2)", () => {
  const save = PUBLISH_CHANGES

  it("is refused with each conflict matched to the change sent, as a spreadsheet's publish orders them", async () => {
    serve({ save: () => refusal(409, "roadmap.conflict", CONFLICT) })

    const outcome = await send(save)

    expect(outcome).toEqual({
      status: "refused",
      conflicts: [
        {
          subject: "roadmap",
          field: "title",
          base: "NHS Wales App",
          pending: "NHS App",
          current: "Their title",
        },
        {
          subject: "roadmap",
          field: "familyId",
          base: FAMILY_ID,
          pending: NEW_FAMILY,
          current: OTHER_FAMILY,
        },
        {
          subject: "item",
          item: BOOKING_EDIT,
          field: "tags",
          base: "Patients, Paper forms",
          pending: "Paper forms, Carers, Wheelchair users",
          current: "Carers, Patients",
          currentTags: [
            { id: CARERS, en: "Carers", cy: "Gofalwyr" },
            { id: PATIENTS, en: "Patients", cy: "Cleifion" },
          ],
        },
        {
          subject: "item",
          item: BOOKING_EDIT,
          field: "organisationIds",
          base: ORG_1,
          pending: [ORG_1, ORG_2].join(","),
          current: [ORG_1, ORG_3].join(","),
        },
        {
          subject: "item",
          item: BOOKING_EDIT,
          field: "details",
          base: "Choose a time\n- Morning",
          pending: "Choose a time\n- Morning\n-- Early",
          current: "Choose a time\n- Evening",
        },
        {
          subject: "item",
          item: PROXY_EDIT,
          field: "phase",
          base: "",
          pending: "Beta",
          current: "",
        },
        {
          subject: "removal",
          removal: WEARABLES_REMOVAL,
          current: { ...WEARABLES, phase: { en: "Beta", cy: "" } },
          fields: [{ field: "phase", base: "Alpha", current: "Beta" }],
        },
        {
          subject: "order",
          placement: "next",
          base: NEXT_ORDER.base,
          pending: NEXT_ORDER.items,
          current: [
            {
              item: { id: PROXY_RESPONSE.id },
              title: { en: "Proxy access", cy: "" },
            },
            {
              item: { id: BOOKING_RESPONSE.id },
              title: { en: "Book GP appointments", cy: "" },
            },
          ],
        },
      ],
      missingItems: [],
    } satisfies PublishOutcome)
  })

  it("is refused with each item edited that is gone, as the very change sent", async () => {
    serve({
      save: () =>
        refusal(409, "roadmap.conflict", {
          ...CONFLICT,
          roadmapConflicts: [],
          itemConflicts: [],
          orderConflicts: [],
          removalConflicts: [],
          missingItemIds: [PROXY_RESPONSE.id],
        }),
    })

    await expect(send(save)).resolves.toEqual({
      status: "refused",
      conflicts: [],
      missingItems: [PROXY_EDIT],
    })
  })

  it("is not-listed, naming the family chosen, the tags by the names sent and the organisations", async () => {
    serve({
      save: () =>
        refusal(409, "roadmap.choice_not_listed", {
          fields: ["familyId"],
          items: [
            {
              itemId: BOOKING_RESPONSE.id,
              tagIds: [PAPER_FORMS],
              organisationIds: [ORG_2],
            },
            { itemId: NEW_ITEM, tagIds: [CARERS], organisationIds: [] },
          ],
        }),
    })

    await expect(send(save)).resolves.toEqual({
      status: "not-listed",
      unlisted: {
        fields: [{ field: "familyId", id: NEW_FAMILY }],
        tags: [
          { en: "Paper forms", cy: "Ffurflenni papur" },
          { en: "Carers", cy: "" },
        ],
        organisationIds: [ORG_2],
      },
    } satisfies PublishOutcome)
  })

  it.each([
    [
      "a conflict on a field not sent",
      refusal(409, "roadmap.conflict", {
        ...CONFLICT,
        roadmapConflicts: [{ field: "vision", current: null }],
      }),
    ],
    [
      "a conflict on an item not sent",
      refusal(409, "roadmap.conflict", {
        ...CONFLICT,
        missingItemIds: [id("ff")],
      }),
    ],
    [
      "tags that are not tags",
      refusal(409, "roadmap.conflict", {
        ...CONFLICT,
        itemConflicts: [
          { itemId: BOOKING_RESPONSE.id, field: "tagIds", current: "Carers" },
        ],
      }),
    ],
    ["conflict params of another shape", refusal(409, "roadmap.conflict")],
    [
      "a tag not sent no longer listed",
      refusal(409, "roadmap.choice_not_listed", {
        fields: [],
        items: [{ itemId: NEW_ITEM, tagIds: [id("fe")], organisationIds: [] }],
      }),
    ],
    [
      "a choice not chosen no longer listed",
      refusal(409, "roadmap.choice_not_listed", {
        fields: ["categoryId"],
        items: [],
      }),
    ],
    [
      "an item not sent given a choice no longer listed",
      refusal(409, "roadmap.choice_not_listed", {
        fields: [],
        items: [{ itemId: id("fd"), tagIds: [], organisationIds: [ORG_2] }],
      }),
    ],
    [
      "an organisation not sent no longer listed",
      refusal(409, "roadmap.choice_not_listed", {
        fields: [],
        items: [
          {
            itemId: BOOKING_RESPONSE.id,
            tagIds: [],
            organisationIds: [ORG_3],
          },
        ],
      }),
    ],
    [
      "nothing no longer listed",
      refusal(409, "roadmap.choice_not_listed", { fields: [], items: [] }),
    ],
    [
      "a conflict on nothing",
      refusal(409, "roadmap.conflict", {
        roadmapConflicts: [],
        itemConflicts: [],
        orderConflicts: [],
        removalConflicts: [],
        missingItemIds: [],
      }),
    ],
    [
      "a family that is not an ID",
      refusal(409, "roadmap.conflict", {
        ...CONFLICT,
        roadmapConflicts: [{ field: "familyId", current: "Community Care" }],
      }),
    ],
    [
      "a title that is none",
      refusal(409, "roadmap.conflict", {
        ...CONFLICT,
        roadmapConflicts: [{ field: "title", current: null }],
      }),
    ],
    [
      "a placement that is none of the six",
      refusal(409, "roadmap.conflict", {
        ...CONFLICT,
        itemConflicts: [
          {
            itemId: BOOKING_RESPONSE.id,
            field: "placement",
            current: "soon",
          },
        ],
      }),
    ],
  ])("rejects %s as outside the contract", async (_name, answer) => {
    serve({ save: () => answer.clone() })

    const error = await rejectionOf(send(save))

    expect(error).toMatchObject({ kind: "invalid-response" })
  })
})

describe("ApiRoadmapRepository.publishRoadmapChanges, a scratch replaced as it is saved (STY-149 S2, D5)", () => {
  const save = PUBLISH_CHANGES

  it("writes and saves the scratch once more, under a new key, when the save finds it replaced", async () => {
    const { sentTo } = serve({
      save: (sent, call) =>
        call === 1
          ? refusal(409, "scratch.version_conflict")
          : saved(sent, call),
    })

    await expect(send(save)).resolves.toEqual(save.done)

    expect(sentTo("discard")).toHaveLength(2)
    expect(sentTo("scratch")).toHaveLength(2)
    const [first, second] = sentTo(save.route)
    expect(keyOf(second ?? expect.fail())).toMatch(UUID)
    expect(keyOf(second ?? expect.fail())).not.toBe(
      keyOf(first ?? expect.fail()),
    )
  })

  it("retries discard, scratch write and save once when PUT meets scratch.version_conflict (STY-220 D1)", async () => {
    const { sentTo } = serve({
      scratch: (sent, call) =>
        call === 1
          ? refusal(409, "scratch.version_conflict")
          : written(sent, call),
    })

    await expect(send(save)).resolves.toEqual(save.done)

    expect(sentTo("discard")).toHaveLength(2)
    expect(sentTo("scratch")).toHaveLength(2)
    expect(sentTo(save.route)).toHaveLength(1)
  })

  it("rejects when PUT meets scratch.version_conflict twice, saving nothing (STY-220 D1)", async () => {
    const { sentTo } = serve({
      scratch: () => refusal(409, "scratch.version_conflict"),
    })

    const error = await rejectionOf(send(save))

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "unknown", retryable: false })
    expect(sentTo("discard")).toHaveLength(2)
    expect(sentTo("scratch")).toHaveLength(2)
    expect(sentTo(save.route)).toEqual([])
  })

  it("rejects, keeping the changes, when the scratch is replaced again", async () => {
    const { sentTo } = serve({
      save: () => refusal(409, "scratch.version_conflict"),
    })

    const error = await rejectionOf(send(save))

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "unknown", retryable: false })
    expect(sentTo("scratch")).toHaveLength(2)
    expect(sentTo(save.route)).toHaveLength(2)
  })
})

describe("ApiRoadmapRepository.setRoadmapPublished with changes, by save-and-publish (STY-150 S1)", () => {
  const save = SAVE_AND_PUBLISH

  it("writes the scratch, then saves and publishes it by its route under a new key, naming the scratch's version", async () => {
    const { writes, sentTo } = serve()

    await expect(send(save)).resolves.toEqual(save.done)

    expect(writes.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "POST /api/v1/tenants/dhcw/tags",
      "POST /api/v1/tenants/dhcw/tags",
      `DELETE ${ROADMAP_PATH}/scratch`,
      `PUT ${ROADMAP_PATH}/scratch`,
      `POST ${ROADMAP_PATH}/${save.route}`,
    ])
    const [saveSent = expect.fail("no save sent")] = sentTo(save.route)
    expect(saveSent.body).toEqual({
      scratchVersion: expect.stringMatching(UUID) as unknown,
      ...save.body,
    })
    expect(keyOf(saveSent)).toMatch(UUID)
    expect(saveSent.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
  })

  it("is what the save came to when it saved nothing: refused for a co-lead's change", async () => {
    serve({ save: () => refusal(409, "roadmap.conflict", CONFLICT) })

    await expect(send(save)).resolves.toMatchObject({ status: "refused" })
  })
})

/** Loses the first save's answer, then answers the next with `replay`. */
function loseFirstSave(replay: Answer) {
  return serve({
    save: (sent, call) =>
      call === 1 ? HttpResponse.error() : replay(sent, call),
  })
}

describe("ApiRoadmapRepository.publishRoadmapChanges, once the save's answer is lost (STY-149 S2, D5)", () => {
  const save = PUBLISH_CHANGES

  it("sends the save once more under the same key, and takes its answer", async () => {
    const { sentTo } = loseFirstSave(saved)

    await expect(send(save)).resolves.toEqual(save.done)

    const [first, replay] = sentTo(save.route)
    expect(keyOf(replay ?? expect.fail())).toBe(keyOf(first ?? expect.fail()))
    expect(replay?.body).toEqual(first?.body)
    expect(sentTo("scratch")).toHaveLength(1)
  })

  it("is unconfirmed when the replay is lost too, sending nothing more", async () => {
    const { sentTo } = loseFirstSave(() => HttpResponse.error())

    await expect(send(save)).resolves.toEqual({ status: "unconfirmed" })
    expect(sentTo("scratch")).toHaveLength(1)
    expect(sentTo(save.route)).toHaveLength(2)
  })

  it("writes and saves the scratch afresh, under a new key, when the replay finds it gone, as after a save that converged", async () => {
    const { sentTo } = serve({
      save: (sent, call) => {
        if (call === 1) return HttpResponse.error()
        if (call === 2) return refusal(409, "scratch.version_conflict")
        return saved(sent, call)
      },
    })

    await expect(send(save)).resolves.toEqual(save.done)

    expect(sentTo("scratch")).toHaveLength(2)
    const [first, replay, fresh] = sentTo(save.route)
    expect(keyOf(replay ?? expect.fail())).toBe(keyOf(first ?? expect.fail()))
    expect(keyOf(fresh ?? expect.fail())).not.toBe(
      keyOf(first ?? expect.fail()),
    )
  })

  it("is unconfirmed when the replay's fresh save, after it found the scratch gone, is lost twice", async () => {
    const { sentTo } = serve({
      save: (_sent, call) =>
        call === 2
          ? refusal(409, "scratch.version_conflict")
          : HttpResponse.error(),
    })

    await expect(send(save)).resolves.toEqual({ status: "unconfirmed" })
    expect(sentTo("scratch")).toHaveLength(2)
    expect(sentTo(save.route)).toHaveLength(4)
  })
})

describe("ApiRoadmapRepository.setRoadmapPublished with changes, once the save's answer is lost (STY-150 S2)", () => {
  it("is unconfirmed when the replay answers the roadmap not published, a co-lead having unpublished it since", async () => {
    const { sentTo } = serve({
      save: (_sent, call) =>
        call === 1
          ? HttpResponse.error()
          : HttpResponse.json({
              ...response,
              publication: null,
            }),
    })

    await expect(send(SAVE_AND_PUBLISH)).resolves.toEqual({
      status: "unconfirmed",
    })
    expect(sentTo("save-and-publish")).toHaveLength(2)
  })
})

describe("ApiRoadmapRepository.publishRoadmapChanges, as the save answers (STY-149 S2)", () => {
  it("says the roadmap isn't public when the save didn't republish it, a co-lead having unpublished it (STY-148 D1)", async () => {
    serve({
      save: () =>
        HttpResponse.json({
          ...response,
          publication: null,
        }),
    })

    await expect(send(PUBLISH_CHANGES)).resolves.toEqual({
      status: "published",
      public: false,
    })
  })

  it.each([
    ["save", PUBLISH_CHANGES, null],
    ["save-and-publish", SAVE_AND_PUBLISH, id("cc")],
  ] as const)(
    "updates #snapshots from %s so a following standalone publish names the saved snapshot (STY-185 D9)",
    async (_label, save, publishedSnapshotId) => {
      const savedSnapshotId = id("cc")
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
      const { reads } = serve({
        save: () => HttpResponse.json(savedResponse),
      })
      const publishedBodies: unknown[] = []
      server.use(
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
      const repository = repositoryFor()
      await repository.listRoadmapItems("nhs-wales-app")
      await save.send(repository, "nhs-wales-app", CHANGES)

      await expect(
        repository.setRoadmapPublished(loadedAs("nhs-wales-app"), {
          published: true,
        }),
      ).resolves.toEqual({ status: "set" })

      expect(reads).toEqual(["roadmaps", "items"])
      expect(publishedBodies).toEqual([
        {
          snapshotId: savedSnapshotId,
          expectedPublishedSnapshotId: publishedSnapshotId,
        },
      ])
    },
  )
})
