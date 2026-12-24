import type { RoadmapOrganisationResponse } from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type {
  NewOrganisationOutcome,
  OrganisationInput,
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

function add(input = DENTAL, tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiTenantListsAdminRepository({
    http: client,
    tenantSlug,
  }).addOrganisation(input)
}

/** Answers each send in turn, the last answer again after, recording each. */
function answerPost(answers: readonly Answer[], tenant = "dhcw"): Sent[] {
  const sent: Sent[] = []
  server.use(
    http.post(
      `/api/v1/tenants/${tenant}/organisations`,
      async ({ request }) => {
        sent.push({
          body: (await request.json()) as Record<string, unknown>,
          headers: request.headers,
        })
        const answer = answers[Math.min(sent.length, answers.length) - 1]
        if (!answer) throw new Error("No answer")
        return answer()
      },
    ),
  )
  return sent
}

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

  it("names its tenant as one encoded path segment", async () => {
    const sent = answerPost([answered], "a%20b")

    await add(DENTAL, "a b")

    expect(sent).toHaveLength(1)
  })

  it("throws for an organisation that was not checked, sending nothing", async () => {
    const sent = answerPost([answered])

    await expect(
      add({ ...DENTAL, shortName: { en: "", cy: "" } }),
    ).rejects.toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })

  const abbreviationTaken =
    (params: Record<string, unknown>): Answer =>
    () =>
      refusal("organisation.abbreviation_taken", params)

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
