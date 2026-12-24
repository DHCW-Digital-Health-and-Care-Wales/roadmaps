import type { RoadmapAssignmentsResponse } from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiRoadmapAssignmentsRepository } from "./api-roadmap-assignments-repository"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const RHYS = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"
const APP = "c0ffee00-0000-4000-8000-000000000021"

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiRoadmapAssignmentsRepository({ http: client, tenantSlug })
}

/** Answers `path` with `answer`, recording each request's path as sent. */
function answer(
  body: RoadmapAssignmentsResponse,
  path = "/api/v1/tenants/dhcw/roadmap-assignments",
): string[] {
  const paths: string[] = []
  server.use(
    http.get(path, ({ request }) => {
      paths.push(new URL(request.url).pathname)
      return HttpResponse.json(body)
    }),
  )
  return paths
}

// The shared seams' cases (a refusal, a lost request, a cancelled call, the answer's
// schema, the path guard) are held once on `createApiHttpClient`; this holds the
// method's own mapping.
describe("ApiRoadmapAssignmentsRepository.listAssignments (STY-180 S1)", () => {
  it("names each roadmap by the API's id for it, in the API's order, with who may be assigned", async () => {
    answer({
      assignments: [
        { roadmapId: APP, personId: PERSON_ID, displayName: "Carys Evans" },
        { roadmapId: APP, personId: RHYS, displayName: "Rhys Pritchard" },
      ],
      assignableMembers: [
        { personId: PERSON_ID, displayName: "Carys Evans" },
        { personId: RHYS, displayName: "Rhys Pritchard" },
      ],
    })

    await expect(repositoryFor().listAssignments()).resolves.toEqual({
      assignments: [
        {
          roadmapLocation: APP,
          personId: PERSON_ID,
          displayName: "Carys Evans",
        },
        { roadmapLocation: APP, personId: RHYS, displayName: "Rhys Pritchard" },
      ],
      assignableMembers: [
        { personId: PERSON_ID, displayName: "Carys Evans" },
        { personId: RHYS, displayName: "Rhys Pritchard" },
      ],
    })
  })

  it("keeps who may be assigned unknown to a member the API doesn't tell", async () => {
    answer({ assignments: [], assignableMembers: null })

    await expect(repositoryFor().listAssignments()).resolves.toEqual({
      assignments: [],
      assignableMembers: null,
    })
  })

  it("reads its own tenant's, the slug one encoded segment", async () => {
    const paths = answer(
      { assignments: [], assignableMembers: [] },
      "/api/v1/tenants/:tenantSlug/roadmap-assignments",
    )

    await repositoryFor("cwm aur/x").listAssignments()

    expect(paths).toEqual(["/api/v1/tenants/cwm%20aur%2Fx/roadmap-assignments"])
  })
})

const ROADMAP = { itemsLocation: APP }
const ASSIGNMENT_PATH = `/api/v1/tenants/dhcw/roadmaps/${APP}/assignments/${RHYS}`

/** Records each request to the assignment and answers in turn, the last repeating. */
function answerInTurn(
  method: "put" | "delete",
  ...answers: (() => Response)[]
): Request[] {
  const requests: Request[] = []
  server.use(
    http[method](ASSIGNMENT_PATH, ({ request }) => {
      requests.push(request)
      const next = answers[Math.min(requests.length, answers.length) - 1]
      if (!next) throw new Error("No answer")
      return next()
    }),
  )
  return requests
}

const ok = () => HttpResponse.json({ status: "ok" })
const lost = () => HttpResponse.error()
const refused = (status: number, code: string) => () =>
  HttpResponse.json({ code, detail: "", params: {} }, { status })

function write(method: "put" | "delete") {
  const repository = repositoryFor()
  return method === "put"
    ? repository.assignLead(ROADMAP, RHYS)
    : repository.unassignLead(ROADMAP, RHYS)
}

// Replay and error kinds are `sendReplayingOnce`'s and `api-error.ts`'s: these hold
// that each write sends to its roadmap's own path, bodyless, and reads what it came to.
describe("ApiRoadmapAssignmentsRepository's writes (STY-168 D5, D6)", () => {
  it.each([
    ["put", "assigned"],
    ["delete", "unassigned"],
  ] as const)(
    "sends a bodyless %s to the roadmap's lead by the API's id, replaying a lost answer under the same key",
    async (method, status) => {
      const requests = answerInTurn(method, lost, ok)

      expect(await write(method)).toEqual({ status })

      expect(requests.map((request) => request.method)).toEqual([
        method.toUpperCase(),
        method.toUpperCase(),
      ])
      const keys = requests.map((request) =>
        request.headers.get("Idempotency-Key"),
      )
      expect(keys[0]).toBeTruthy()
      expect(new Set(keys).size).toBe(1)
      for (const request of requests) {
        expect(request.headers.has("Content-Type")).toBe(false)
        expect(await request.text()).toBe("")
      }
    },
  )

  it.each(["put", "delete"] as const)(
    "leaves a %s unconfirmed when its replay is lost too",
    async (method) => {
      answerInTurn(method, lost)
      expect(await write(method)).toEqual({ status: "unconfirmed" })
    },
  )

  it.each(["put", "delete"] as const)(
    "reads a %s refused as not found as its outcome",
    async (method) => {
      answerInTurn(method, refused(404, "request.not_found"))
      expect(await write(method)).toEqual({ status: "not-found" })
    },
  )

  it.each([
    ["put", 403, "authz.forbidden", "forbidden"],
    ["put", 404, "request.not_found", "not-found"],
    ["delete", 403, "authz.forbidden", "forbidden"],
    ["delete", 404, "request.not_found", "not-found"],
  ] as const)(
    "leaves a %s unconfirmed when its replay is refused with %i, saying so for the session to be checked (CHO-143 S1)",
    async (method, status, code, replayRefused) => {
      answerInTurn(method, lost, refused(status, code))
      expect(await write(method)).toEqual({
        status: "unconfirmed",
        replayRefused,
      })
    },
  )

  it("reads an assignment refused as not eligible as its outcome", async () => {
    answerInTurn("put", refused(409, "assignment.not_eligible"))
    expect(await write("put")).toEqual({ status: "not-eligible" })
  })

  it.each([
    ["put", 403, "authz.forbidden", "forbidden"],
    ["delete", 401, "auth.unauthenticated", "unauthenticated"],
  ] as const)(
    "rejects a %s refused with %i for the page to handle",
    async (method, status, code, kind) => {
      answerInTurn(method, refused(status, code))
      await expect(write(method)).rejects.toMatchObject({ kind })
    },
  )

  it("writes to its own tenant's roadmap, each segment encoded", async () => {
    const paths: string[] = []
    server.use(
      http.put(
        "/api/v1/tenants/:tenant/roadmaps/:roadmap/assignments/:person",
        ({ request }) => {
          paths.push(new URL(request.url).pathname)
          return ok()
        },
      ),
    )

    await repositoryFor("cwm aur/x").assignLead({ itemsLocation: "a/b" }, "c d")

    expect(paths).toEqual([
      "/api/v1/tenants/cwm%20aur%2Fx/roadmaps/a%2Fb/assignments/c%20d",
    ])
  })
})
