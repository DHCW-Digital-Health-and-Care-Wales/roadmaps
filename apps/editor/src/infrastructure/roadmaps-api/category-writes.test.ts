import type { RoadmapCategoryResponse } from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type { Category } from "@/domain/roadmap/category"
import type {
  CategoryChangeOutcome,
  NewCategoryOutcome,
} from "@/domain/roadmap/category-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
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

const CATEGORY: Category = {
  id: "5b0f1c2a-1d2e-4f30-8a41-000000000021",
  name: { en: "Public Health", cy: "Iechyd y Cyhoedd" },
  retiredAt: null,
}
const PATHS = {
  post: "/api/v1/tenants/dhcw/categories",
  patch: `/api/v1/tenants/dhcw/categories/${CATEGORY.id}`,
}
/** The category as the API answers a write with. */
const ANSWERED: RoadmapCategoryResponse = {
  id: CATEGORY.id,
  name: { en: "Dental", cy: null },
  retiredAt: null,
}
const SAVED = {
  status: "saved",
  category: {
    id: CATEGORY.id,
    name: { en: "Dental", cy: "" },
    retiredAt: null,
  },
}

type Answer = () => Response

const answered: Answer = () => HttpResponse.json(ANSWERED)
const lost: Answer = () => HttpResponse.error()
const unreadable: Answer = () => HttpResponse.json({ id: "x" })
const conflict =
  (params: Record<string, unknown>): Answer =>
  () =>
    refusal("category.conflict", params)

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiTenantListsAdminRepository({ http: client, tenantSlug })
}

/** Answers each send of a write in turn, the last answer again after, recording each. */
function answerWrite(
  method: keyof typeof PATHS,
  answers: readonly Answer[],
  path = PATHS[method],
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

const add = (name: LocalisedText = { en: "Dental", cy: "" }) =>
  repositoryFor().addCategory(name)
const change = (
  name: LocalisedText = { en: "Dental", cy: CATEGORY.name.cy },
  category = CATEGORY,
) => repositoryFor().changeCategory({ category, name })

const WRITES = [
  ["POST", "post", () => add()],
  ["PATCH", "patch", () => change()],
] as const

describe("ApiTenantListsAdminRepository.addCategory (STY-245 S1)", () => {
  it("POSTs the name, no Welsh as null, under a new UUIDv7 and idempotency key, as the signed-in person", async () => {
    const sent = answerWrite("post", [answered])

    await expect(add({ en: " Eye  care ", cy: " " })).resolves.toEqual(SAVED)
    await add({ en: "Eye care", cy: "Gofal  llygaid" })

    const [first, second] = sent
    expect(first?.body).toEqual({
      id: expect.stringMatching(UUID7) as unknown,
      name: { en: "Eye care", cy: null },
    })
    expect(second?.body.name).toEqual({ en: "Eye care", cy: "Gofal llygaid" })
    expect(first?.headers.get("Idempotency-Key")).toMatch(UUID)
    expect(first?.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
    expect(second?.body.id).not.toBe(first?.body.id)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first?.headers.get("Idempotency-Key"),
    )
  })

  it("throws for a name checkCategoryName refuses, sending nothing", async () => {
    const sent = answerWrite("post", [answered])

    await expect(add({ en: "", cy: "" })).rejects.toMatchObject({
      kind: "unknown",
    })
    expect(sent).toEqual([])
  })
})

describe("ApiTenantListsAdminRepository.changeCategory (STY-245 S2)", () => {
  it.each<[string, LocalisedText, LocalisedText, unknown]>([
    [
      "its English, the Welsh left alone exactly as stored",
      { en: "Public Health", cy: "Iechyd  y Cyhoedd" },
      { en: "Dental ", cy: "Iechyd  y Cyhoedd" },
      {
        base: { en: "Public Health", cy: "Iechyd  y Cyhoedd" },
        value: { en: "Dental", cy: "Iechyd  y Cyhoedd" },
      },
    ],
    [
      "its Welsh cleared, the English left alone exactly as stored",
      { en: "Public  Health", cy: "Iechyd" },
      { en: "Public  Health", cy: "" },
      {
        base: { en: "Public  Health", cy: "Iechyd" },
        value: { en: "Public  Health", cy: null },
      },
    ],
    [
      "its first Welsh",
      { en: "Dental", cy: "" },
      { en: "Dental", cy: "Deintyddol" },
      {
        base: { en: "Dental", cy: null },
        value: { en: "Dental", cy: "Deintyddol" },
      },
    ],
  ])("PATCHes %s, as one pair", async (_what, stored, typed, name) => {
    const sent = answerWrite("patch", [answered])

    await expect(change(typed, { ...CATEGORY, name: stored })).resolves.toEqual(
      SAVED,
    )
    expect(sent[0]?.body).toEqual({ name })
    expect(sent[0]?.headers.get("Idempotency-Key")).toMatch(UUID)
  })

  it("names its tenant and category as one encoded path segment each", async () => {
    const sent = answerWrite(
      "patch",
      [answered],
      "/api/v1/tenants/a%20b/categories/c%2Fd",
    )

    await repositoryFor("a b").changeCategory({
      category: { ...CATEGORY, id: "c/d" },
      name: { en: "Dental", cy: "" },
    })

    expect(sent).toHaveLength(1)
  })

  it.each([
    ["changes nothing", CATEGORY.name],
    ["was not checked", { en: "", cy: "" }],
  ])("throws for a change that %s, sending nothing", async (_why, name) => {
    const sent = answerWrite("patch", [answered])

    await expect(change(name)).rejects.toMatchObject({ kind: "unknown" })
    expect(sent).toEqual([])
  })

  it("is not found once the category is gone", async () => {
    answerWrite("patch", [() => errorEnvelope(404, "request.not_found")])

    await expect(change()).resolves.toEqual({ status: "category-not-found" })
  })
})

const HELD = { en: "Public Health", cy: "Iechyd Pawb" }
const THEIRS = conflict({ conflicts: [{ field: "name", current: HELD }] })

describe("a category write's refusals, whichever send they answer (STY-245 D9)", () => {
  it.each<
    [
      string,
      "post" | "patch",
      () => Promise<NewCategoryOutcome | CategoryChangeOutcome>,
      Answer,
      NewCategoryOutcome | CategoryChangeOutcome,
    ]
  >([
    [
      "a POST's name in use",
      "post",
      add,
      () => refusal("category.name_taken"),
      { status: "name-taken" },
    ],
    [
      "a POST at the limit",
      "post",
      add,
      () => refusal("category.limit_reached"),
      { status: "limit-reached" },
    ],
    [
      "a PATCH's name in use",
      "patch",
      change,
      () => refusal("category.name_taken"),
      { status: "name-taken" },
    ],
    [
      "a PATCH in conflict, with what keeping it comes to",
      "patch",
      change,
      THEIRS,
      {
        status: "refused",
        conflict: {
          pending: { en: "Dental", cy: "Iechyd Pawb" },
          current: HELD,
        },
      },
    ],
  ])("settle %s", async (_what, method, write, refused, outcome) => {
    answerWrite(method, [refused])
    await expect(write()).resolves.toEqual(outcome)

    const sent = answerWrite(method, [lost, refused])
    await expect(write()).resolves.toEqual(outcome)
    expect(sent).toHaveLength(2)
  })

  it.each([
    ["no conflicts", { conflicts: [] }],
    ["another field", { conflicts: [{ field: "colour", current: "#fff" }] }],
    ["no current name", { conflicts: [{ field: "name" }] }],
    ["none", {}],
  ])(
    "reject a conflict whose params name %s, as an answer outside the contract",
    async (_what, params) => {
      answerWrite("patch", [conflict(params)])
      await expect(change()).rejects.toMatchObject({ kind: "invalid-response" })

      answerWrite("patch", [lost, conflict(params)])
      await expect(change()).rejects.toMatchObject({ kind: "invalid-response" })
    },
  )
})

describe.each(WRITES)(
  "a category %s, once its answer is lost (CHO-143, STY-245 D9)",
  (_name, method, write) => {
    it.each([
      ["dropped", lost],
      ["unreadable", unreadable],
    ])(
      "is saved as the replay answers it, once %s, though renamed since",
      async (_how, first) => {
        const sent = answerWrite(method, [first, answered])

        await expect(write()).resolves.toEqual(SAVED)

        const [one, two] = sent
        expect(sent).toHaveLength(2)
        expect(two?.body).toEqual(one?.body)
        expect(two?.headers.get("Idempotency-Key")).toBe(
          one?.headers.get("Idempotency-Key"),
        )
      },
    )

    it("rejects a replay the session has ended for", async () => {
      answerWrite(method, [
        lost,
        () => errorEnvelope(401, "auth.unauthenticated"),
      ])

      await expect(write()).rejects.toMatchObject({ kind: "unauthenticated" })
    })

    it.each<[string, Answer]>([
      ["403", () => errorEnvelope(403, "authz.forbidden")],
      ["404 with a code", () => errorEnvelope(404, "request.not_found")],
      ["404 with none", () => new HttpResponse(null, { status: 404 })],
      ["422", () => errorEnvelope(422, "request.invalid")],
      ["429", () => new HttpResponse(null, { status: 429 })],
      ["idempotency conflict", () => refusal("request.idempotency_conflict")],
      ["500", () => new HttpResponse(null, { status: 500 })],
      ["dropped answer", lost],
      ["unreadable answer", unreadable],
    ])("is unconfirmed after a replay's %s", async (_what, second) => {
      const sent = answerWrite(method, [lost, second])

      await expect(write()).resolves.toEqual({ status: "unconfirmed" })
      expect(sent).toHaveLength(2)
    })
  },
)
