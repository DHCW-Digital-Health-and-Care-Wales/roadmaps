import type { RoadmapOrganisationResponse } from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type { Organisation } from "@/domain/roadmap/organisation"
import {
  organisationInputOf,
  type NewOrganisationOutcome,
  type OrganisationChangeOutcome,
  type OrganisationInput,
} from "@/domain/roadmap/organisation-changes"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiTenantListsAdminRepository } from "./api-tenant-lists-admin-repository"
import {
  PERSON_ID,
  refusal,
  UUID,
  UUID7,
  type Sent,
} from "./testing/api-roadmap-harness"
import { errorEnvelope } from "./testing/error-envelope"

// The replay answers no organisation write names (403, 422, 429, 500 and the rest) are
// `settle-write.test.ts`'s.

const DENTAL: OrganisationInput = {
  name: { en: "Welsh Dental Committee", cy: "Pwyllgor Deintyddol Cymru" },
  shortName: { en: "Dental", cy: "Deintyddol" },
  abbreviation: { en: "WDC", cy: "PDC" },
  national: true,
}
/** As the API answers, edited since by someone else, so that nothing sent is echoed. */
const ANSWERED: RoadmapOrganisationResponse = {
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000031",
  name: { en: "Dental Wales", cy: null },
  shortName: { en: "Dental", cy: null },
  abbreviation: null,
  national: false,
  retiredAt: null,
}
const SAVED = {
  status: "saved",
  organisation: {
    id: ANSWERED.id,
    name: { en: "Dental Wales", cy: "" },
    shortName: { en: "Dental", cy: "" },
    abbreviation: null,
    national: false,
  },
}

type Answer = () => Response

const answered: Answer = () => HttpResponse.json(ANSWERED, { status: 201 })
const lost: Answer = () => HttpResponse.error()

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiTenantListsAdminRepository({ http: client, tenantSlug })
}

const add = (input = DENTAL) => repositoryFor().addOrganisation(input)

/** Answers each send of a write in turn, the last answer again after, recording each. */
function answerWrite(
  method: "post" | "patch",
  answers: readonly Answer[],
  path: string,
): Sent[] {
  const sent: Sent[] = []
  server.use(
    http[method](path, async ({ request }) => {
      sent.push({
        body: (await request.json()) as Record<string, unknown>,
        headers: request.headers,
      })
      const answer = answers[Math.min(sent.length, answers.length) - 1]
      if (!answer) throw new Error("No answer")
      return answer()
    }),
  )
  return sent
}

const answerPost = (answers: readonly Answer[]) =>
  answerWrite("post", answers, "/api/v1/tenants/dhcw/organisations")

const abbreviationTaken =
  (params: Record<string, unknown>): Answer =>
  () =>
    refusal("organisation.abbreviation_taken", params)

describe("ApiTenantListsAdminRepository.addOrganisation (STY-246 S1)", () => {
  it("POSTs all it holds under a new UUIDv7 and idempotency key, as the signed-in person", async () => {
    const sent = answerPost([answered])

    await expect(add()).resolves.toEqual(SAVED)
    await add()

    const [first, second] = sent
    expect(first?.body).toEqual({
      id: expect.stringMatching(UUID7) as unknown,
      ...DENTAL,
    })
    expect(first?.headers.get("Idempotency-Key")).toMatch(UUID)
    expect(first?.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
    expect(second?.body.id).not.toBe(first?.body.id)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first?.headers.get("Idempotency-Key"),
    )
  })

  it("sends no Welsh, and no abbreviation, as null", async () => {
    const sent = answerPost([answered])

    await add({
      name: { en: " Dental  Wales ", cy: " " },
      shortName: { en: "Dental", cy: "" },
      abbreviation: { en: " ", cy: "" },
      national: false,
    })
    await add({ ...DENTAL, abbreviation: { en: "WDC", cy: "" } })

    expect(sent[0]?.body).toMatchObject({
      name: { en: "Dental Wales", cy: null },
      shortName: { en: "Dental", cy: null },
      abbreviation: null,
      national: false,
    })
    expect(sent[1]?.body.abbreviation).toEqual({ en: "WDC", cy: null })
  })

  it("throws for an organisation that was not checked, sending nothing", async () => {
    const sent = answerPost([answered])

    await expect(
      add({ ...DENTAL, shortName: { en: "", cy: "" } }),
    ).rejects.toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })

  it.each<[string, Answer, NewOrganisationOutcome]>([
    [
      "a name in use",
      () => refusal("organisation.name_taken"),
      { status: "name-taken" },
    ],
    [
      "an abbreviation in use",
      abbreviationTaken({ language: "en" }),
      { status: "abbreviation-taken", language: "en" },
    ],
    [
      "an abbreviation in use in Welsh alone",
      abbreviationTaken({ language: "cy" }),
      { status: "abbreviation-taken", language: "cy" },
    ],
    [
      "a full list",
      () => refusal("organisation.limit_reached"),
      { status: "limit-reached" },
    ],
  ])(
    "settles %s, whichever send it answers",
    async (_what, refused, outcome) => {
      answerPost([refused])
      await expect(add()).resolves.toEqual(outcome)

      const sent = answerPost([lost, refused])
      await expect(add()).resolves.toEqual(outcome)
      expect(sent).toHaveLength(2)
    },
  )

  it.each([{}, { language: "fr" }, { language: null }])(
    "rejects an abbreviation in use whose params are %j, on either send, as an answer outside the contract",
    async (params) => {
      answerPost([abbreviationTaken(params)])
      await expect(add()).rejects.toMatchObject({ kind: "invalid-response" })

      answerPost([lost, abbreviationTaken(params)])
      await expect(add()).rejects.toMatchObject({ kind: "invalid-response" })
    },
  )

  it("is saved as the replay answers it once its answer is lost, though changed since", async () => {
    const sent = answerPost([lost, answered])

    await expect(add()).resolves.toEqual(SAVED)

    const [one, two] = sent
    expect(sent).toHaveLength(2)
    expect(two?.body).toEqual(one?.body)
    expect(two?.headers.get("Idempotency-Key")).toBe(
      one?.headers.get("Idempotency-Key"),
    )
  })

  it("rejects a replay the session has ended for", async () => {
    answerPost([lost, () => errorEnvelope(401, "auth.unauthenticated")])

    await expect(add()).rejects.toMatchObject({ kind: "unauthenticated" })
  })

  // The first send may have added it, whatever has gone since (CHO-143 D3).
  it("is unconfirmed after a replay's 404", async () => {
    answerPost([lost, () => errorEnvelope(404, "request.not_found")])

    await expect(add()).resolves.toEqual({ status: "unconfirmed" })
  })
})

/** Stored before its texts were collapsed, so a half left alone can be told from one sent. */
const STORED: Organisation = {
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000031",
  name: { en: "Dental  Wales", cy: "Deintyddol  Cymru" },
  shortName: { en: "Den  tal", cy: "Dein  tyddol" },
  abbreviation: { en: "D  W", cy: "D  C" },
  national: false,
}
const PATCHED = `/api/v1/tenants/dhcw/organisations/${STORED.id}`

const answerPatch = (answers: readonly Answer[], path = PATCHED) =>
  answerWrite("patch", answers, path)

/** Changes `organisation` to what `over` gives, by default its English name. */
const change = (
  over: Partial<OrganisationInput> = {
    name: { en: "Dental", cy: STORED.name.cy },
  },
  organisation = STORED,
) =>
  repositoryFor().changeOrganisation({
    organisation,
    input: { ...organisationInputOf(organisation), ...over },
  })

describe("ApiTenantListsAdminRepository.changeOrganisation (STY-275 S2)", () => {
  it.each<
    [string, Partial<OrganisationInput>, Record<string, unknown>, Organisation?]
  >([
    [
      "one language of each text, the other exactly as stored, and the flag",
      {
        name: { en: " Dental  Trust ", cy: STORED.name.cy },
        shortName: { en: STORED.shortName.en, cy: "Dannedd" },
        abbreviation: { en: "DT", cy: "D  C" },
        national: true,
      },
      {
        name: {
          base: STORED.name,
          value: { en: "Dental Trust", cy: STORED.name.cy },
        },
        shortName: {
          base: STORED.shortName,
          value: { en: STORED.shortName.en, cy: "Dannedd" },
        },
        abbreviation: {
          base: STORED.abbreviation,
          value: { en: "DT", cy: "D  C" },
        },
        national: { base: false, value: true },
      },
    ],
    [
      "only what changes",
      { national: true },
      { national: { base: false, value: true } },
    ],
    [
      "a Welsh short name cleared, as null",
      { shortName: { en: STORED.shortName.en, cy: "" } },
      {
        shortName: {
          base: STORED.shortName,
          value: { en: STORED.shortName.en, cy: null },
        },
      },
    ],
    [
      "an abbreviation cleared, as null",
      { abbreviation: { en: "", cy: "" } },
      { abbreviation: { base: STORED.abbreviation, value: null } },
    ],
    [
      "a first abbreviation, from null",
      { abbreviation: { en: "DW", cy: "" } },
      { abbreviation: { base: null, value: { en: "DW", cy: null } } },
      { ...STORED, abbreviation: null },
    ],
  ])("PATCHes %s", async (_what, over, body, organisation) => {
    const sent = answerPatch([answered])

    await expect(change(over, organisation)).resolves.toEqual(SAVED)
    await change(over, organisation)

    const [first, second] = sent
    expect(first?.body).toEqual(body)
    expect(first?.headers.get("Idempotency-Key")).toMatch(UUID)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first?.headers.get("Idempotency-Key"),
    )
  })

  it("names its tenant and organisation as one encoded path segment each", async () => {
    const sent = answerPatch(
      [answered],
      "/api/v1/tenants/a%20b/organisations/c%2Fd",
    )
    const organisation = { ...STORED, id: "c/d" }

    await repositoryFor("a b").changeOrganisation({
      organisation,
      input: { ...organisationInputOf(organisation), national: true },
    })

    expect(sent).toHaveLength(1)
  })

  it.each([
    ["changes nothing", {}],
    ["was not checked", { shortName: { en: "", cy: "" } }],
  ])("throws for a change that %s, sending nothing", async (_why, over) => {
    const sent = answerPatch([answered])

    await expect(change(over)).rejects.toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })

  const conflict =
    (...conflicts: { field: string; current?: unknown }[]): Answer =>
    () =>
      refusal("organisation.conflict", { conflicts })
  const THEIRS = { en: "Theirs", cy: null }

  it.each<
    [string, Partial<OrganisationInput>, Answer, OrganisationChangeOutcome]
  >([
    [
      "a name in use",
      { name: DENTAL.name },
      () => refusal("organisation.name_taken"),
      { status: "name-taken" },
    ],
    [
      "an abbreviation in use",
      { abbreviation: DENTAL.abbreviation },
      abbreviationTaken({ language: "cy" }),
      { status: "abbreviation-taken", language: "cy" },
    ],
    [
      "every text in conflict, in the form's order, with what keeping each comes to",
      {
        name: { en: "Dental", cy: STORED.name.cy },
        shortName: { en: STORED.shortName.en, cy: "Dannedd" },
        abbreviation: { en: "DT", cy: "D  C" },
      },
      conflict(
        { field: "abbreviation", current: null },
        { field: "shortName", current: THEIRS },
        { field: "name", current: { en: "Theirs", cy: "Eu henw" } },
      ),
      {
        status: "refused",
        conflicts: [
          {
            field: "name",
            pending: { en: "Dental", cy: "Eu henw" },
            current: { en: "Theirs", cy: "Eu henw" },
          },
          {
            field: "shortName",
            pending: { en: "Theirs", cy: "Dannedd" },
            current: { en: "Theirs", cy: "" },
          },
          {
            field: "abbreviation",
            pending: { en: "DT", cy: "D  C" },
            current: { en: "", cy: "" },
          },
        ],
      },
    ],
  ])(
    "settles %s, whichever send it answers",
    async (_what, over, refused, outcome) => {
      answerPatch([refused])
      await expect(change(over)).resolves.toEqual(outcome)

      const sent = answerPatch([lost, refused])
      await expect(change(over)).resolves.toEqual(outcome)
      expect(sent).toHaveLength(2)
    },
  )

  it.each<[string, Answer]>([
    ["no language for an abbreviation in use", abbreviationTaken({})],
    ["no conflict", conflict()],
    ["no conflicts at all", () => refusal("organisation.conflict", {})],
    [
      "the national flag, which can't conflict",
      conflict(
        { field: "name", current: THEIRS },
        { field: "national", current: true },
      ),
    ],
    ["a text with nothing held", conflict({ field: "name", current: null })],
    ["a text not sent", conflict({ field: "shortName", current: THEIRS })],
    [
      "a text twice",
      conflict(
        { field: "name", current: THEIRS },
        { field: "name", current: THEIRS },
      ),
    ],
  ])(
    "rejects a refusal naming %s, on either send, as an answer outside the contract",
    async (_what, refused) => {
      answerPatch([refused])
      await expect(change()).rejects.toMatchObject({ kind: "invalid-response" })

      answerPatch([lost, refused])
      await expect(change()).rejects.toMatchObject({ kind: "invalid-response" })
    },
  )

  it("is saved as the replay answers it once its answer is lost, though changed since", async () => {
    const sent = answerPatch([lost, answered])

    await expect(change()).resolves.toEqual(SAVED)

    const [one, two] = sent
    expect(sent).toHaveLength(2)
    expect(two?.body).toEqual(one?.body)
    expect(two?.headers.get("Idempotency-Key")).toBe(
      one?.headers.get("Idempotency-Key"),
    )
  })

  it("rejects a replay the session has ended for", async () => {
    answerPatch([lost, () => errorEnvelope(401, "auth.unauthenticated")])

    await expect(change()).rejects.toMatchObject({ kind: "unauthenticated" })
  })

  // The first send may have changed it before it went (CHO-143 D3).
  it("is not found once it is gone, but unconfirmed after a replay's 404", async () => {
    const gone: Answer = () => errorEnvelope(404, "request.not_found")

    answerPatch([gone])
    await expect(change()).resolves.toEqual({
      status: "organisation-not-found",
    })

    answerPatch([lost, gone])
    await expect(change()).resolves.toEqual({ status: "unconfirmed" })
  })
})
