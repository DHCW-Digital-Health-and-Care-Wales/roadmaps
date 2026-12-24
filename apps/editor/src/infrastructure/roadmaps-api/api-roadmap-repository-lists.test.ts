import { delay, HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it } from "vitest"

import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { FamilyEdit } from "@/domain/roadmap/family-changes"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import {
  answerGet,
  FAMILIES,
  PERSON_ID,
  refusal,
  repositoryFor,
  UUID,
  UUID7,
  type Sent,
} from "./testing/api-roadmap-harness"
import { errorEnvelope } from "./testing/error-envelope"

const CATEGORIES = [
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000021",
    name: { en: "Public Health & Apps", cy: "Iechyd y Cyhoedd ac Apiau" },
    retiredAt: null,
  },
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000022",
    name: { en: "GP & Community Services", cy: null },
    retiredAt: "2026-12-01T09:00:00Z",
  },
]
const ORGANISATIONS = [
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000031",
    abbreviation: null,
    shortName: { en: "All Wales", cy: "Cymru gyfan" },
    name: { en: "All Wales", cy: "Cymru gyfan" },
    national: true,
    retiredAt: null,
  },
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000032",
    abbreviation: { en: "CAVUHB", cy: null },
    shortName: { en: "Cardiff and Vale", cy: "Caerdydd a’r Fro" },
    name: { en: "Cardiff and Vale University Health Board", cy: null },
    national: false,
    retiredAt: "2026-12-01T09:00:00Z",
  },
]

const SINGLE_RECORD_ID = FAMILIES[0]?.id ?? expect.fail("no family")
/** Single Record, as the domain has it: the base of each change. */
const SINGLE_RECORD: Family = {
  id: SINGLE_RECORD_ID,
  name: { en: "Single Record", cy: "Cofnod Sengl" },
  colour: "#12a3c9",
}
/** Its new names, its English alone changed. */
const SHARED_CARE = { en: "Shared Care", cy: "Cofnod Sengl" }
/** The `name` that renames it: its Welsh name goes back as it was read. */
const RENAMED = {
  base: { en: "Single Record", cy: "Cofnod Sengl" },
  value: { en: "Shared Care", cy: "Cofnod Sengl" },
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

const newFamily = {
  name: { en: "  Shared Care ", cy: " " },
  colour: " #00796B",
}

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

const queriesOf = (requests: readonly Request[]) =>
  requests.map(({ url }) => new URL(url).search)

describe("ApiRoadmapRepository.listFamilies, listCategories (STY-129 S1), listOrganisations (STY-133 S1) and listTags (STY-253 S1)", () => {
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

  it("lists the tenant's categories, retired ones too, mapped to the domain's, in the API's order (STY-271 S1)", async () => {
    const requests = answerGet("/api/v1/tenants/dhcw/categories", () =>
      HttpResponse.json({ categories: CATEGORIES }),
    )

    await expect(repositoryFor().listCategories()).resolves.toEqual([
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000021",
        name: { en: "Public Health & Apps", cy: "Iechyd y Cyhoedd ac Apiau" },
        retiredAt: null,
      },
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000022",
        name: { en: "GP & Community Services", cy: "" },
        retiredAt: "2026-12-01T09:00:00Z",
      },
    ] satisfies Category[])
    expect(queriesOf(requests)).toEqual(["?includeRetired=true"])
  })

  it("lists the tenant's organisations, retired ones too, mapped to the domain's, in the API's order (STY-271 S1)", async () => {
    const requests = answerGet("/api/v1/tenants/dhcw/organisations", () =>
      HttpResponse.json({ organisations: ORGANISATIONS }),
    )

    await expect(repositoryFor().listOrganisations()).resolves.toEqual([
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000031",
        abbreviation: null,
        shortName: { en: "All Wales", cy: "Cymru gyfan" },
        name: { en: "All Wales", cy: "Cymru gyfan" },
        national: true,
        retiredAt: null,
      },
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000032",
        abbreviation: { en: "CAVUHB", cy: "" },
        shortName: { en: "Cardiff and Vale", cy: "Caerdydd a’r Fro" },
        name: { en: "Cardiff and Vale University Health Board", cy: "" },
        national: false,
        retiredAt: "2026-12-01T09:00:00Z",
      },
    ] satisfies Organisation[])
    expect(queriesOf(requests)).toEqual(["?includeRetired=true"])
    expect(requests[0]?.headers.has("X-Roadmaps-Person-Id")).toBe(false)
  })

  it("lists the tenant's tags, mapped to the domain's, in the API's order (STY-253 S1)", async () => {
    answerGet("/api/v1/tenants/dhcw/tags", () =>
      HttpResponse.json({
        tags: [
          {
            id: "5b0f1c2a-1d2e-4f30-8a41-000000000042",
            name: { en: "Patient safety", cy: "Diogelwch cleifion" },
          },
          {
            id: "5b0f1c2a-1d2e-4f30-8a41-000000000041",
            name: { en: "Accessibility", cy: null },
          },
        ],
      }),
    )

    await expect(repositoryFor().listTags()).resolves.toEqual([
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000042",
        en: "Patient safety",
        cy: "Diogelwch cleifion",
      },
      {
        id: "5b0f1c2a-1d2e-4f30-8a41-000000000041",
        en: "Accessibility",
        cy: "",
      },
    ] satisfies RoadmapTag[])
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
    [
      "tags",
      (r: RoadmapRepository, o?: RepositoryReadOptions) => r.listTags(o),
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

describe("ApiRoadmapRepository.addFamily (STY-134 S1)", () => {
  it("POSTs the checked input, a blank Welsh name as null, under a new UUIDv7 id and idempotency key, as the signed-in person", async () => {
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

  it("POSTs its Welsh name, collapsed as the API keeps it (STY-274 S2)", async () => {
    const sent = answerFamilyWrite("post", (each) =>
      HttpResponse.json(addedFamily(each), { status: 201 }),
    )

    await repositoryFor().addFamily({
      name: { en: "Shared Care", cy: " Gofal  a Rennir " },
      colour: "#00796b",
    })

    expect(sent[0]?.body.name).toEqual({
      en: "Shared Care",
      cy: "Gofal a Rennir",
    })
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

  it.each([
    ["name-taken", "the API finds the name in use", "family.name_taken"],
    [
      "limit-reached",
      "the tenant is at its limit of families (CHO-082 S2)",
      "family.limit_reached",
    ],
  ] as const)("is %s when %s", async (status, _when, code) => {
    answerFamilyWrite("post", () => refusal(code))

    await expect(repositoryFor().addFamily(newFamily)).resolves.toEqual({
      status,
    })
  })

  it("rejects a server failure, sending it once", async () => {
    const sent = answerFamilyWrite("post", () =>
      errorEnvelope(500, "server.internal_error"),
    )

    await expect(repositoryFor().addFamily(newFamily)).rejects.toMatchObject({
      kind: "unknown",
      status: 500,
    })
    expect(sent).toHaveLength(1)
  })

  it("throws for input checkFamilyInput refuses, sending nothing", async () => {
    const sent = answerFamilyWrite("post", () => HttpResponse.json({}))

    const error: unknown = await repositoryFor()
      .addFamily({ name: { en: " ", cy: "" }, colour: "#00796b" })
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })
})

describe("ApiRoadmapRepository.changeFamily (STY-134 S1)", () => {
  it.each([
    ["its English name", { name: SHARED_CARE }, { name: RENAMED }],
    [
      "its Welsh name",
      { name: { en: "Single Record", cy: "Cofnod Unigol" } },
      {
        name: {
          base: RENAMED.base,
          value: { en: "Single Record", cy: "Cofnod Unigol" },
        },
      },
    ],
    [
      "its Welsh name, cleared to null,",
      { name: { en: "Single Record", cy: "" } },
      {
        name: { base: RENAMED.base, value: { en: "Single Record", cy: null } },
      },
    ],
    [
      "its colour",
      { colour: "#00796b" },
      { colour: { base: "#12a3c9", value: "#00796b" } },
    ],
    [
      "both",
      { name: SHARED_CARE, colour: "#00796b" },
      {
        name: RENAMED,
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
      changeOf({
        name: { en: "  Shared Care ", cy: "Cofnod Sengl" },
        colour: " #00796B",
      }),
    )

    expect(sent[0]?.body).toEqual({
      name: RENAMED,
      colour: { base: "#12a3c9", value: "#00796b" },
    })
  })

  it("sends a colour alone for a family whose stored name could not be given now (CHO-080 D5)", async () => {
    const sent = answerFamilyWrite("patch", () =>
      HttpResponse.json(FAMILIES[0]),
    )
    const stored = {
      ...SINGLE_RECORD,
      name: { en: "Single\u200bRecord", cy: "" },
    }

    await repositoryFor().changeFamily(changeOf({ colour: "#00796b" }, stored))

    expect(sent[0]?.body).toEqual({
      colour: { base: "#12a3c9", value: "#00796b" },
    })
  })

  it("sends the language left alone exactly as stored, though it could not be given now (CHO-080 D5)", async () => {
    const sent = answerFamilyWrite("patch", () =>
      HttpResponse.json(FAMILIES[0]),
    )
    const stored = {
      ...SINGLE_RECORD,
      name: { en: "Single  \u200bRecord", cy: "" },
    }

    await repositoryFor().changeFamily(
      changeOf({ name: { en: stored.name.en, cy: "Cofnod  Sengl" } }, stored),
    )

    expect(sent[0]?.body).toEqual({
      name: {
        base: { en: "Single  \u200bRecord", cy: null },
        value: { en: "Single  \u200bRecord", cy: "Cofnod Sengl" },
      },
    })
  })

  it("sends no Welsh name as null, both sides", async () => {
    const sent = answerFamilyWrite("patch", () =>
      HttpResponse.json(FAMILIES[0]),
    )
    const english = { ...SINGLE_RECORD, name: { en: "Single Record", cy: "" } }

    await repositoryFor().changeFamily(
      changeOf({ name: { en: "Shared Care", cy: "" } }, english),
    )

    expect(sent[0]?.body).toEqual({
      name: {
        base: { en: "Single Record", cy: null },
        value: { en: "Shared Care", cy: null },
      },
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
        ...changeOf({ name: SHARED_CARE }),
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
      () => errorEnvelope(404, "request.not_found"),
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
            {
              field: "name",
              current: { en: "Care Record", cy: "Cofnod Gofal" },
            },
            { field: "colour", current: "#000000" },
          ],
        }),
      {
        status: "refused",
        conflicts: [
          {
            field: "name",
            base: SINGLE_RECORD.name,
            // Their Welsh stays, as this change is to the English alone.
            pending: { en: "Shared Care", cy: "Cofnod Gofal" },
            current: { en: "Care Record", cy: "Cofnod Gofal" },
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
        changeOf({ name: SHARED_CARE, colour: "#00796b" }),
      ),
    ).resolves.toEqual(outcome)
  })

  it.each([
    ["no conflicts", {}],
    ["no conflict named", { conflicts: [] }],
    [
      "a field it can't name",
      { conflicts: [{ field: "nameEn", current: "x" }] },
    ],
    ["no current value", { conflicts: [{ field: "colour" }] }],
    [
      "a field not changed",
      { conflicts: [{ field: "name", current: { en: "x", cy: null } }] },
    ],
    [
      "a name in one language",
      { conflicts: [{ field: "name", current: "x" }] },
    ],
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

  it("rejects a server failure, sending it once", async () => {
    const sent = answerFamilyWrite("patch", () =>
      errorEnvelope(500, "server.internal_error"),
    )

    await expect(
      repositoryFor().changeFamily(changeOf({ colour: "#00796b" })),
    ).rejects.toMatchObject({ kind: "unknown", status: 500 })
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

// Which replays settle a write is `settleWrite`'s: these hold what each family write
// makes of one.
describe("ApiRoadmapRepository's family writes, once their answer is lost (CHO-143 S1)", () => {
  /** Loses the write's first answer, then answers its replay with `replay`. */
  function loseAnswer(
    method: "post" | "patch",
    replay: (sent: Sent) => Response,
  ) {
    const sent = answerFamilyWrite(method, (each) =>
      sent.length === 1 ? HttpResponse.error() : replay(each),
    )
    return sent
  }

  it.each(FAMILY_WRITES)(
    "%s is saved, as the replay under the same key and body answers it",
    async (_name, method, write, answer) => {
      const sent = loseAnswer(method, answer)

      const outcome = await write(repositoryFor())

      expect(outcome.status).toBe("saved")
      const [first, replay] = sent
      expect(sent).toHaveLength(2)
      expect(replay?.body).toEqual(first?.body)
      expect(replay?.headers.get("Idempotency-Key")).toBe(
        first?.headers.get("Idempotency-Key"),
      )
    },
  )

  it.each(FAMILY_WRITES)(
    "%s is unconfirmed when its replay finds no family, retired since it may have been written",
    async (_name, method, write) => {
      loseAnswer(method, () => errorEnvelope(404, "request.not_found"))

      await expect(write(repositoryFor())).resolves.toEqual({
        status: "unconfirmed",
      })
    },
  )

  it.each(FAMILY_WRITES)(
    "%s takes an answer whose colour is not #rrggbb as one it can't read, unconfirmed once replayed",
    async (_name, method, write) => {
      const sent = answerFamilyWrite(method, () =>
        HttpResponse.json({ ...FAMILIES[0], colour: "teal" }),
      )

      await expect(write(repositoryFor())).resolves.toEqual({
        status: "unconfirmed",
      })
      expect(sent).toHaveLength(2)
    },
  )
})
