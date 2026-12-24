import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiTenantListsAdminRepository } from "./api-tenant-lists-admin-repository"
import { PERSON_ID, refusal, UUID } from "./testing/api-roadmap-harness"
import { errorEnvelope } from "./testing/error-envelope"

const RETIRED_AT = "2026-12-24T09:00:00Z"
const CATEGORY = {
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000021",
  name: { en: "Dental", cy: null },
}
const ORGANISATION = {
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000031",
  name: { en: "Dental Wales", cy: null },
  shortName: { en: "Dental", cy: null },
  abbreviation: null,
  national: false,
}

type Answer = () => Response

const lost: Answer = () => HttpResponse.error()
const unreadable: Answer = () => HttpResponse.json({ id: "x" })

const client = createApiHttpClient({
  personId: () => PERSON_ID,
  onPersonMismatch: vi.fn(),
  onActivity: vi.fn(),
})
const repositoryFor = (tenantSlug = "dhcw") =>
  new ApiTenantListsAdminRepository({ http: client, tenantSlug })

/** Answers each send of a write in turn, recording each as sent. */
function answerPost(path: string, answers: readonly Answer[]) {
  const sent: { body: string; headers: Headers }[] = []
  server.use(
    http.post(path, async ({ request }) => {
      const answer = answers[sent.length]
      sent.push({ body: await request.text(), headers: request.headers })
      return answer?.() ?? expect.fail("Sent once too often")
    }),
  )
  return sent
}

const PATH = `/api/v1/tenants/dhcw/categories/${CATEGORY.id}/retire`
const retired: Answer = () =>
  HttpResponse.json({ ...CATEGORY, retiredAt: RETIRED_AT })
const retire = () => repositoryFor().retireCategory(CATEGORY.id)

const MOVES = [
  ["category", "retire", RETIRED_AT],
  ["category", "reinstate", null],
  ["organisation", "retire", RETIRED_AT],
  ["organisation", "reinstate", null],
] as const

describe.each(MOVES)(
  "ApiTenantListsAdminRepository, for a %s to %s (STY-247 S1, S2)",
  (list, action, retiredAt) => {
    const [entry, segment] =
      list === "category"
        ? [CATEGORY, "categories"]
        : [ORGANISATION, "organisations"]
    const path = `/api/v1/tenants/dhcw/${segment}/${entry.id}/${action}`
    const move = () => {
      const repository = repositoryFor()
      const methods = {
        category: {
          retire: () => repository.retireCategory(entry.id),
          reinstate: () => repository.reinstateCategory(entry.id),
        },
        organisation: {
          retire: () => repository.retireOrganisation(entry.id),
          reinstate: () => repository.reinstateOrganisation(entry.id),
        },
      }
      return methods[list][action]()
    }

    // The API answers the same whether it moved the entry or found it so.
    it("POSTs no body, under an idempotency key, and gives the entry as answered", async () => {
      const sent = answerPost(path, [
        () => HttpResponse.json({ ...entry, retiredAt }),
      ])

      await expect(move()).resolves.toEqual({
        status: "saved",
        entry: expect.objectContaining({
          id: entry.id,
          name: { en: entry.name.en, cy: "" },
          retiredAt,
        }) as unknown,
      })

      expect(sent).toHaveLength(1)
      expect(sent[0]?.body).toBe("")
      expect(sent[0]?.headers.has("Content-Type")).toBe(false)
      expect(sent[0]?.headers.get("Idempotency-Key")).toMatch(UUID)
    })

    it.each([
      ["the first send", []],
      ["the replay", [lost]],
    ])(
      "is unconfirmed, and not sent again, when %s finds it since moved back (D12)",
      async (_which, before) => {
        const movedBack: Answer = () =>
          HttpResponse.json({
            ...entry,
            retiredAt: retiredAt === null ? RETIRED_AT : null,
          })
        const answers = [...before, movedBack]
        const sent = answerPost(path, answers)

        await expect(move()).resolves.toEqual({ status: "unconfirmed" })
        expect(sent).toHaveLength(answers.length)
      },
    )
  },
)

// All four are sent as one, so the rest is tested on one.
describe("Retiring or reinstating an entry", () => {
  it("names its tenant and entry as one encoded path segment each", async () => {
    let pathname = ""
    server.use(
      http.post("*", ({ request }) => {
        pathname = new URL(request.url).pathname
        return retired()
      }),
    )

    await repositoryFor("a/b").retireCategory("../c?d")

    expect(pathname).toMatch(
      /\/tenants\/a%2Fb\/categories\/\.\.%2Fc%3Fd\/retire$/,
    )
  })

  it("is not found once the entry is gone", async () => {
    const sent = answerPost(PATH, [
      () => errorEnvelope(404, "request.not_found"),
    ])

    await expect(retire()).resolves.toEqual({ status: "not-found" })
    expect(sent).toHaveLength(1)
  })

  it.each([
    ["403", () => errorEnvelope(403, "authz.forbidden"), "forbidden"],
    [
      "404 with no code",
      () => new HttpResponse(null, { status: 404 }),
      "not-found",
    ],
  ])("rejects a first send's %s", async (_what, answer, kind) => {
    const sent = answerPost(PATH, [answer])

    await expect(retire()).rejects.toMatchObject({ kind })
    expect(sent).toHaveLength(1)
  })

  it("is sent once more, still with no body, under the same key when its answer is lost", async () => {
    const sent = answerPost(PATH, [lost, retired])

    await expect(retire()).resolves.toMatchObject({ status: "saved" })

    expect(sent).toHaveLength(2)
    expect(sent[1]?.body).toBe("")
    expect(sent[1]?.headers.get("Idempotency-Key")).toBe(
      sent[0]?.headers.get("Idempotency-Key"),
    )
  })

  it("rejects a replay the session has ended for", async () => {
    answerPost(PATH, [lost, () => errorEnvelope(401, "auth.unauthenticated")])

    await expect(retire()).rejects.toMatchObject({ kind: "unauthenticated" })
  })

  it.each<[string, Answer]>([
    ["403", () => errorEnvelope(403, "authz.forbidden")],
    ["404 with a code", () => errorEnvelope(404, "request.not_found")],
    ["404 with none", () => new HttpResponse(null, { status: 404 })],
    ["422", () => errorEnvelope(422, "request.invalid")],
    ["429", () => new HttpResponse(null, { status: 429 })],
    ["idempotency conflict", () => refusal("request.idempotency_conflict")],
    ["dropped answer", lost],
    ["unreadable answer", unreadable],
  ])("is unconfirmed after a replay's %s", async (_what, second) => {
    const sent = answerPost(PATH, [lost, second])

    await expect(retire()).resolves.toEqual({ status: "unconfirmed" })
    expect(sent).toHaveLength(2)
  })
})
