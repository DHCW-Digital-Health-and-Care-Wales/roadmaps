import { delay, HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"
import { z } from "zod/mini"

import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import {
  createApiHttpClient,
  type ApiHttpClientOptions,
} from "./api-http-client"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const PERSON_HEADER = "X-Roadmaps-Person-Id"
const zThing = z.object({ name: z.string() })

function envelope(status: number, code: string): Response {
  return HttpResponse.json({ detail: "d", code, params: {} }, { status })
}

function clientWith(options: Partial<ApiHttpClientOptions> = {}) {
  const callbacks = {
    personId: vi.fn<() => string | null>(() => PERSON_ID),
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
    ...options,
  }
  return { client: createApiHttpClient(callbacks), ...callbacks }
}

/** Resolves to whatever the promise rejects with; fails if it resolves. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => expect.fail("expected the promise to reject"),
    (reason: unknown) => reason,
  )
}

/** Records each request to `/api/v1/things` and answers with `answer`. */
function recordThings(
  answer: () => Response | Promise<Response> = () =>
    HttpResponse.json({ name: "thing" }),
): Request[] {
  const requests: Request[] = []
  server.use(
    http.all("/api/v1/things", ({ request }) => {
      requests.push(request)
      return answer()
    }),
  )
  return requests
}

describe("createApiHttpClient: requests (S3)", () => {
  it("GETs a same-origin /api/v1 path and parses the answer with its schema", async () => {
    const requests = recordThings()
    const { client } = clientWith()

    await expect(client.get("/things", zThing)).resolves.toEqual({
      name: "thing",
    })

    const [request] = requests
    expect(new URL(request?.url ?? "").origin).toBe(window.location.origin)
    expect(request?.method).toBe("GET")
    expect(request?.headers.get("Accept")).toBe("application/json")
    // A GET changes nothing, so it asserts no person (D4), and has no body to type.
    expect(request?.headers.has(PERSON_HEADER)).toBe(false)
    expect(request?.headers.has("Content-Type")).toBe(false)
    // The browser's defaults: a no-cors request would drop the person header.
    expect(request?.mode).toBe("cors")
    expect(request?.credentials).toBe("same-origin")
  })

  it("sends the signed-in person on an authenticated POST, and JSON only with a body (D4, D14)", async () => {
    const requests = recordThings()
    const { client } = clientWith()

    await client.post("/things", zThing, { body: { name: "new" } })
    await client.post("/things", zThing)

    const [withBody, bodyless] = requests
    expect(withBody?.headers.get(PERSON_HEADER)).toBe(PERSON_ID)
    expect(withBody?.headers.get("Content-Type")).toBe("application/json")
    expect(await withBody?.json()).toEqual({ name: "new" })
    expect(bodyless?.headers.get(PERSON_HEADER)).toBe(PERSON_ID)
    expect(bodyless?.headers.has("Content-Type")).toBe(false)
    expect(await bodyless?.text()).toBe("")
  })

  it("asserts no person on a public POST, such as starting a sign-in (D4)", async () => {
    const requests = recordThings()
    const { client, personId } = clientWith()

    await client.post("/things", zThing, {
      access: "public",
      body: { name: "x" },
    })

    expect(requests[0]?.headers.has(PERSON_HEADER)).toBe(false)
    expect(requests[0]?.headers.get("Content-Type")).toBe("application/json")
    expect(personId).not.toHaveBeenCalled()
  })

  it("sends a write's idempotency key only when given one (STY-129 S1)", async () => {
    const requests = recordThings()
    const { client } = clientWith()
    const key = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"

    await client.post("/things", zThing, { idempotencyKey: key })
    await client.post("/things", zThing)

    const [keyed, unkeyed] = requests
    expect(keyed?.headers.get("Idempotency-Key")).toBe(key)
    expect(keyed?.headers.get(PERSON_HEADER)).toBe(PERSON_ID)
    expect(unkeyed?.headers.has("Idempotency-Key")).toBe(false)
  })

  it("PATCHes as a POST writes: the signed-in person, a JSON body, the idempotency key, activity and a person mismatch (STY-134 S1)", async () => {
    let answer: () => Response = () => HttpResponse.json({ name: "changed" })
    const requests = recordThings(() => answer())
    const { client, onActivity, onPersonMismatch } = clientWith()
    const key = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"

    await expect(
      client.patch("/things", zThing, {
        body: { name: "changed" },
        idempotencyKey: key,
      }),
    ).resolves.toEqual({ name: "changed" })
    answer = () => envelope(409, "auth.person_mismatch")
    const error = await rejectionOf(client.patch("/things", zThing))

    const [request] = requests
    expect(request?.method).toBe("PATCH")
    expect(request?.headers.get(PERSON_HEADER)).toBe(PERSON_ID)
    expect(request?.headers.get("Content-Type")).toBe("application/json")
    expect(request?.headers.get("Idempotency-Key")).toBe(key)
    expect(await request?.json()).toEqual({ name: "changed" })
    expect(onActivity).toHaveBeenCalledOnce()
    expect(onPersonMismatch).toHaveBeenCalledOnce()
    expect(error).toMatchObject({ kind: "unauthenticated", status: 409 })
  })

  it("PUTs as a POST writes: the signed-in person, a JSON body, activity, and a refusal through the error envelope (STY-149 S2)", async () => {
    let answer: () => Response = () => HttpResponse.json({ name: "put" })
    const requests = recordThings(() => answer())
    const { client, onActivity, onPersonMismatch } = clientWith()

    await expect(
      client.put("/things", zThing, { body: { name: "put" } }),
    ).resolves.toEqual({ name: "put" })
    answer = () => envelope(409, "auth.person_mismatch")
    const mismatch = await rejectionOf(client.put("/things", zThing))
    answer = () => envelope(404, "request.not_found")
    const missing = await rejectionOf(client.put("/things", zThing))

    const [request] = requests
    expect(request?.method).toBe("PUT")
    expect(request?.headers.get(PERSON_HEADER)).toBe(PERSON_ID)
    expect(request?.headers.get("Content-Type")).toBe("application/json")
    expect(request?.headers.get("Idempotency-Key")).toBeNull()
    expect(await request?.json()).toEqual({ name: "put" })
    expect(onActivity).toHaveBeenCalledOnce()
    expect(onPersonMismatch).toHaveBeenCalledOnce()
    expect(mismatch).toMatchObject({ kind: "unauthenticated", status: 409 })
    expect(missing).toMatchObject({ kind: "not-found", status: 404 })
  })

  it("DELETEs with no body or Content-Type: the signed-in person, the idempotency key, activity and refusals through the error envelope (STY-113 D8)", async () => {
    let answer: () => Response = () => HttpResponse.json({ name: "gone" })
    const requests = recordThings(() => answer())
    const { client, onActivity, onPersonMismatch } = clientWith()

    await expect(
      client.delete("/things", zThing, { idempotencyKey: "key-1" }),
    ).resolves.toEqual({ name: "gone" })
    answer = () => envelope(409, "auth.person_mismatch")
    const mismatch = await rejectionOf(client.delete("/things", zThing))
    answer = () => envelope(409, "member.last_admin")
    const refused = await rejectionOf(client.delete("/things", zThing))

    const [request] = requests
    expect(request?.method).toBe("DELETE")
    expect(request?.headers.get(PERSON_HEADER)).toBe(PERSON_ID)
    expect(request?.headers.has("Content-Type")).toBe(false)
    expect(request?.headers.get("Idempotency-Key")).toBe("key-1")
    expect(await request?.text()).toBe("")
    expect(onActivity).toHaveBeenCalledOnce()
    expect(onPersonMismatch).toHaveBeenCalledOnce()
    expect(mismatch).toMatchObject({ kind: "unauthenticated", status: 409 })
    expect(refused).toMatchObject({
      kind: "unknown",
      status: 409,
      code: "member.last_admin",
    })
  })

  it("sends no person header while no person is known", async () => {
    const requests = recordThings()
    const { client } = clientWith({ personId: () => null })

    await client.post("/things", zThing)

    expect(requests[0]?.headers.has(PERSON_HEADER)).toBe(false)
  })
})

describe("createApiHttpClient: failures (S3)", () => {
  it.each([
    ["an answer short of a field", () => HttpResponse.json({})],
    ["a body that is not JSON", () => HttpResponse.text("<html></html>")],
    ["an empty body", () => new HttpResponse(null, { status: 200 })],
  ])("maps %s to invalid-response", async (_name, answer) => {
    recordThings(answer)

    const error = await rejectionOf(clientWith().client.get("/things", zThing))

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "invalid-response", retryable: false })
  })

  it("maps a refusal through the API's error envelope, 401 as unauthenticated", async () => {
    recordThings(() => envelope(401, "auth.unauthenticated"))

    const error = await rejectionOf(clientWith().client.get("/things", zThing))

    expect(error).toMatchObject({
      kind: "unauthenticated",
      status: 401,
      retryable: false,
    })
  })

  it("maps a fetch failure to a retryable network error", async () => {
    recordThings(() => HttpResponse.error())

    const error = await rejectionOf(clientWith().client.get("/things", zThing))

    expect(error).toMatchObject({ kind: "network", retryable: true })
  })

  it("calls onPersonMismatch before rejecting a person mismatch (D8)", async () => {
    recordThings(() => envelope(409, "auth.person_mismatch"))
    const { client, onPersonMismatch } = clientWith()

    const error = await rejectionOf(client.post("/things", zThing))

    expect(onPersonMismatch).toHaveBeenCalledOnce()
    expect(error).toMatchObject({ kind: "unauthenticated", status: 409 })
  })

  it.each([
    ["a 409 with another code", () => envelope(409, "request.invalid")],
    ["a 409 that is no envelope", () => HttpResponse.text("", { status: 409 })],
    ["a 401", () => envelope(401, "auth.unauthenticated")],
  ])("treats %s as no person mismatch (D8)", async (_name, answer) => {
    recordThings(answer)
    const { client, onPersonMismatch } = clientWith()

    await rejectionOf(client.post("/things", zThing))

    expect(onPersonMismatch).not.toHaveBeenCalled()
  })
})

describe("createApiHttpClient: cancellation (S3)", () => {
  it("rejects with the abort reason when the signal is already aborted", async () => {
    recordThings()
    const reason = new DOMException("Cancelled", "AbortError")

    await expect(
      clientWith().client.get("/things", zThing, {
        signal: AbortSignal.abort(reason),
      }),
    ).rejects.toBe(reason)
  })

  it("rejects with the abort reason when aborted mid-request", async () => {
    recordThings(async () => {
      await delay("infinite")
      return HttpResponse.json({})
    })
    const controller = new AbortController()
    const reason = new Error("custom abort reason")

    const pending = clientWith().client.get("/things", zThing, {
      signal: controller.signal,
    })
    controller.abort(reason)

    await expect(pending).rejects.toBe(reason)
  })

  it.each([
    ["a successful", 200],
    ["an error", 500],
  ])(
    "rejects with the abort reason when aborted before %s answer is read",
    async (_name, status) => {
      const controller = new AbortController()
      const reason = new Error("custom abort reason")
      recordThings(() => {
        controller.abort(reason)
        return HttpResponse.json({ name: "late" }, { status })
      })

      await expect(
        clientWith().client.get("/things", zThing, {
          signal: controller.signal,
        }),
      ).rejects.toBe(reason)
    },
  )
})

describe("createApiHttpClient: activity (D10)", () => {
  it("reports each successful authenticated answer as activity", async () => {
    recordThings()
    const { client, onActivity } = clientWith()

    await client.get("/things", zThing)
    await client.post("/things", zThing)

    expect(onActivity).toHaveBeenCalledTimes(2)
  })

  it.each([
    [
      "a public call",
      (client: ReturnType<typeof clientWith>["client"]) =>
        client.post("/things", zThing, { access: "public" }),
      () => HttpResponse.json({ name: "x" }),
    ],
    [
      "a refusal",
      (client: ReturnType<typeof clientWith>["client"]) =>
        client.get("/things", zThing),
      () => envelope(401, "auth.unauthenticated"),
    ],
    [
      "a success that breaks the contract",
      (client: ReturnType<typeof clientWith>["client"]) =>
        client.get("/things", zThing),
      () => HttpResponse.json({}),
    ],
    [
      "a call that asks for none",
      (client: ReturnType<typeof clientWith>["client"]) =>
        client.post("/things", zThing, { activity: false }),
      () => HttpResponse.json({ name: "x" }),
    ],
  ])("reports no activity for %s", async (_name, call, answer) => {
    recordThings(answer)
    const { client, onActivity } = clientWith()

    await call(client).catch(() => undefined)

    expect(onActivity).not.toHaveBeenCalled()
  })
})

describe("createApiHttpClient: paths", () => {
  it.each([
    "/../health",
    "/me/../auth/sign-out",
    "//example.test/me",
    "/me?x=1",
    "/me#x",
    "/a\\b",
  ])(
    "refuses %s, which would leave the path it names, and sends nothing",
    async (path) => {
      const requests = recordThings()

      await expect(clientWith().client.post(path, zThing)).rejects.toThrow(
        TypeError,
      )
      expect(requests).toEqual([])
    },
  )
})

describe("createApiHttpClient: structured query (STY-225 S2, STY-186 D2)", () => {
  it("encodes structured query parameters on GET and DELETE while keeping method headers intact", async () => {
    const requests = recordThings()
    const { client } = clientWith()
    const version = "0190f1c2-0000-7000-8000-0000000000aa"

    await client.get("/things", zThing, {
      query: { limit: "10", cursor: undefined },
    })
    await client.delete("/things", zThing, {
      query: { expectedVersion: version },
    })

    const [got, deleted] = requests
    expect(new URL(got?.url ?? "").pathname).toBe("/api/v1/things")
    expect(new URL(got?.url ?? "").search).toBe("?limit=10")
    expect(got?.headers.has(PERSON_HEADER)).toBe(false)
    expect(new URL(deleted?.url ?? "").pathname).toBe("/api/v1/things")
    expect(new URL(deleted?.url ?? "").search).toBe(
      `?expectedVersion=${version}`,
    )
    expect(deleted?.headers.get(PERSON_HEADER)).toBe(PERSON_ID)
    expect(deleted?.headers.has("Content-Type")).toBe(false)
    expect(await deleted?.text()).toBe("")
  })

  it("omits the query string when query is empty or every value is undefined", async () => {
    const requests = recordThings()
    const { client } = clientWith()

    await client.delete("/things", zThing, { query: {} })
    await client.delete("/things", zThing, {
      query: { expectedVersion: undefined },
    })

    expect(requests.map((request) => new URL(request.url).search)).toEqual([
      "",
      "",
    ])
    expect(requests.every((request) => !request.url.includes("?"))).toBe(true)
  })

  it("percent-encodes special characters safely without injecting parameters or altering the path", async () => {
    const requests = recordThings()
    const { client } = clientWith()
    const tricky = "a&injected=1#frag?x=2 /%2F cymraeg ŵ"

    await client.get("/things", zThing, { query: { filter: tricky } })

    const sent = new URL(requests[0]?.url ?? "")
    expect(sent.pathname).toBe("/api/v1/things")
    expect(sent.hash).toBe("")
    expect([...sent.searchParams.entries()]).toEqual([["filter", tricky]])
  })

  it("still refuses ? or # in path even when query is passed, sending nothing", async () => {
    const requests = recordThings()
    const { client } = clientWith()

    await expect(
      client.delete("/things?a=1", zThing, {
        query: { expectedVersion: "v1" },
      }),
    ).rejects.toThrow(TypeError)
    await expect(
      client.get("/things#top", zThing, { query: { a: "1" } }),
    ).rejects.toThrow(TypeError)
    expect(requests).toEqual([])
  })

  it("refuses an empty query parameter name and sends nothing", async () => {
    const requests = recordThings()
    const { client } = clientWith()

    await expect(
      client.get("/things", zThing, { query: { "": "1" } }),
    ).rejects.toThrow(TypeError)
    expect(requests).toEqual([])
  })

  it("keeps query parameter values out of invalid-response diagnostics", async () => {
    const planted = "PLANTED-QUERY-7f3a"
    recordThings(() => HttpResponse.json({}))

    const error = await rejectionOf(
      clientWith().client.delete("/things", zThing, {
        query: { expectedVersion: planted },
      }),
    )

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "invalid-response" })
    expect((error as AppError).message).not.toContain(planted)
  })
})
