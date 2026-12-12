import type { ErrorCode, MeResponse } from "@roadmaps/api-types"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { apiSessionOf, type AuthState } from "@/domain/auth/auth-client"
import {
  GOOGLE_PROVIDER,
  MOCK_PROVIDER,
} from "@/domain/auth/testing/test-api-session"
import { AppError } from "@/lib/errors"

import {
  createApiAuthClient,
  type ApiAuthClientHandle,
  type ApiAuthClientOptions,
} from "./api-auth-client"
import { ApiError } from "./api-error"
import { createTestMeResponse } from "./testing/me-response"
import type { ApiHttpClient, ApiWriteOptions } from "./api-http-client"
import { toApiSession } from "./to-api-session"

const NOW = new Date("2026-11-28T09:00:00Z").getTime()
const MINUTE = 60_000
const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const OTHER_PERSON_ID = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"
const IDLE_EXPIRES_AT = NOW + 60 * MINUTE
const ABSOLUTE_EXPIRES_AT = NOW + 10 * 60 * MINUTE
const SIGNED_IN_AT = NOW - 5 * MINUTE

function iso(ms: number): string {
  return new Date(ms).toISOString()
}

function me(overrides: Partial<MeResponse> = {}): MeResponse {
  return createTestMeResponse(NOW, overrides)
}

/** An expired state, holding the session `me()` signed in (ADR-018 Option 15). */
function expired(lastError?: "sign-out-failed" | "session-check-failed") {
  return {
    status: "expired",
    session: toApiSession(me()),
    ...(lastError === undefined ? {} : { lastError }),
  }
}

type Answer = () => unknown

/** A refusal as the HTTP client rejects with it. */
function refusal(status: number, code?: "auth.person_mismatch"): Answer {
  return () => {
    throw new ApiError(status === 401 || code ? "unauthenticated" : "unknown", {
      status,
      code: code ?? (status === 401 ? "auth.unauthenticated" : undefined),
      retryable: status >= 500,
    })
  }
}

const networkFailure: Answer = () => {
  throw new AppError("network")
}

/**
 * A scripted `ApiHttpClient`: each path answers from its queue (the last answer repeats),
 * and a person mismatch calls `onPersonMismatch` before rejecting, as the real one does.
 */
function createScriptedHttp() {
  const queues = new Map<string, Answer[]>()
  const calls: { method: string; path: string; options: ApiWriteOptions }[] = []
  let onPersonMismatch: () => void = () => undefined

  async function answer(
    method: string,
    path: string,
    options: ApiWriteOptions,
  ) {
    calls.push({ method, path, options })
    await Promise.resolve()
    const queue = queues.get(`${method} ${path}`) ?? []
    const next = queue.length > 1 ? queue.shift() : queue[0]
    if (!next) throw new Error(`No answer for ${method} ${path}`)
    try {
      return next()
    } catch (error) {
      if (error instanceof ApiError && error.code === "auth.person_mismatch") {
        onPersonMismatch()
      }
      throw error
    }
  }

  const http = {
    get: vi.fn(
      (path: string, _schema: unknown, options: ApiWriteOptions = {}) =>
        answer("GET", path, options),
    ),
    post: vi.fn(
      (path: string, _schema: unknown, options: ApiWriteOptions = {}) =>
        answer("POST", path, options),
    ),
  } as unknown as ApiHttpClient

  return {
    http,
    calls,
    /** Queues answers for `method path`. */
    on(method: "GET" | "POST", path: string, ...answers: Answer[]) {
      queues.set(`${method} ${path}`, answers)
    },
    wireMismatch(callback: () => void) {
      onPersonMismatch = callback
    },
  }
}

let scripted: ReturnType<typeof createScriptedHttp>
let client: ApiAuthClientHandle | undefined
const navigate = vi.fn<(url: string) => void>()
const onSignOut = vi.fn()

function start(options: Partial<ApiAuthClientOptions> = {}) {
  client = createApiAuthClient({
    http: scripted.http,
    navigate,
    onSignOut,
    ...options,
  })
  scripted.wireMismatch(client.notePersonMismatch)
  return client
}

/** Lets pending answers settle (fake timers leave microtasks alone). */
async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
}

/** A client that has found the person signed in. */
async function startConnected(options: Partial<ApiAuthClientOptions> = {}) {
  scripted.on("GET", "/me", () => me())
  const started = start(options)
  await settle()
  expect(started.getSnapshot().status).toBe("connected")
  return started
}

function state(): AuthState {
  if (!client) throw new Error("No client")
  return client.getSnapshot()
}

/** An answer the test settles later, with another answer, once it has moved on. */
function deferred() {
  let settle: (next: Answer) => void = () => undefined
  const answer: Answer = () =>
    new Promise((resolve) => {
      // Settles as `next` does: its value, or what it throws.
      settle = (next) => {
        resolve(Promise.resolve().then(next))
      }
    })
  return {
    answer,
    settle: (next: Answer) => {
      settle(next)
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  scripted = createScriptedHttp()
  navigate.mockReset()
  onSignOut.mockReset()
})

afterEach(() => {
  client?.dispose()
  client = undefined
  vi.useRealTimers()
})

describe("createApiAuthClient: the session check on start (S2)", () => {
  it("asks who is signed in and holds the session, with no token", async () => {
    await startConnected()

    expect(client?.mode).toBe("api")
    expect(state()).toEqual({
      status: "connected",
      expiresAt: IDLE_EXPIRES_AT,
      session: {
        personId: PERSON_ID,
        displayName: "Alex Lead",
        identities: [
          {
            id: "a1b2c3d4-0000-4000-8000-000000000001",
            provider: "local_mock",
            email: "alex@example.test",
            lastSignInAt: SIGNED_IN_AT,
            linkedAt: NOW - 100 * MINUTE,
          },
        ],
        memberships: [
          {
            tenantId: "a1b2c3d4-0000-4000-8000-000000000002",
            tenantSlug: "dhcw",
            name: {
              en: "Digital Health and Care Wales",
              cy: "Iechyd a Gofal Digidol Cymru",
            },
            role: {
              id: "a1b2c3d4-0000-4000-8000-000000000003",
              name: "Product Lead",
              systemKey: "product_lead",
            },
            permissions: ["roadmaps:edit", "roadmaps:publish"],
          },
        ],
        idleExpiresAt: IDLE_EXPIRES_AT,
        absoluteExpiresAt: ABSOLUTE_EXPIRES_AT,
        signedInAt: SIGNED_IN_AT,
        provider: "local_mock",
      },
    })
    expect(client?.personId()).toBe(PERSON_ID)
  })

  it("holds a tenant with no Welsh name as the domain's empty Welsh", async () => {
    scripted.on("GET", "/me", () =>
      me({
        memberships: me().memberships.map((membership) => ({
          ...membership,
          name: { ...membership.name, cy: null },
        })),
      }),
    )
    start()
    await settle()

    expect(apiSessionOf(state())?.memberships[0]?.name).toEqual({
      en: "Digital Health and Care Wales",
      cy: "",
    })
  })

  it("caps expiresAt at the absolute expiry", async () => {
    scripted.on("GET", "/me", () =>
      me({
        session: {
          ...me().session,
          absoluteExpiresAt: iso(NOW + 30 * MINUTE),
        },
      }),
    )
    start()
    await settle()

    expect(state()).toMatchObject({ expiresAt: NOW + 30 * MINUTE })
  })

  it("starts initializing, then is ready when nobody is signed in (401)", async () => {
    scripted.on("GET", "/me", refusal(401))
    start()

    expect(state()).toEqual({ status: "initializing" })
    await settle()
    expect(state()).toEqual({ status: "ready" })
  })

  it.each([
    ["a network failure", networkFailure],
    ["a 5xx", refusal(503)],
    [
      "an answer that breaks the contract",
      () => {
        throw new AppError("invalid-response")
      },
    ],
  ])("moves to error when the check meets %s", async (_name, answer) => {
    scripted.on("GET", "/me", answer)
    start()
    await settle()

    expect(state()).toEqual({ status: "error", error: "session-check-failed" })
  })
})

describe("createApiAuthClient: the enabled providers (STY-123 S1)", () => {
  it("asks for them on start, beside the session check, as a public read", async () => {
    scripted.on("GET", "/me", refusal(401))
    scripted.on("GET", "/auth/providers", () => ({
      providers: [GOOGLE_PROVIDER, MOCK_PROVIDER],
    }))
    start()

    expect(client?.getProviders()).toEqual({ status: "loading" })
    expect(
      scripted.calls.map(({ method, path }) => `${method} ${path}`),
    ).toEqual(["GET /me", "GET /auth/providers"])
    expect(scripted.calls[1]?.options).toEqual({
      access: "public",
      activity: false,
    })
    await settle()

    expect(client?.getProviders()).toEqual({
      status: "loaded",
      providers: [GOOGLE_PROVIDER, MOCK_PROVIDER],
    })
  })

  it.each([
    ["a network failure", networkFailure],
    ["a 5xx", refusal(503)],
    ["no provider enabled", () => ({ providers: [] })],
  ])(
    "is unavailable on %s, leaving the session as it is",
    async (_name, answer) => {
      scripted.on("GET", "/auth/providers", answer)
      await startConnected()

      expect(client?.getProviders()).toEqual({ status: "unavailable" })
      expect(state().status).toBe("connected")
      expect(state()).not.toHaveProperty("lastError")
    },
  )

  it("asks again when refreshed, telling its listeners", async () => {
    scripted.on("GET", "/me", refusal(401))
    scripted.on("GET", "/auth/providers", networkFailure, () => ({
      providers: [GOOGLE_PROVIDER],
    }))
    start()
    await settle()
    expect(client?.getProviders()).toEqual({ status: "unavailable" })
    const listener = vi.fn()
    client?.subscribeProviders(listener)

    const refreshing = client?.refreshProviders()
    expect(client?.getProviders()).toEqual({ status: "loading" })
    await refreshing

    expect(client?.getProviders()).toEqual({
      status: "loaded",
      providers: [GOOGLE_PROVIDER],
    })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it("keeps the latest answer when an earlier read answers last", async () => {
    scripted.on("GET", "/me", refusal(401))
    const first = deferred()
    scripted.on("GET", "/auth/providers", first.answer, () => ({
      providers: [MOCK_PROVIDER],
    }))
    start()
    await settle()

    await client?.refreshProviders()
    first.settle(networkFailure)
    await settle()

    expect(client?.getProviders()).toEqual({
      status: "loaded",
      providers: [MOCK_PROVIDER],
    })
  })
})

describe("createApiAuthClient: signing in (S2, D14)", () => {
  it("posts the provider chosen and the path to come back to, and leaves for the address returned (STY-109 D14, STY-123)", async () => {
    scripted.on("GET", "/me", refusal(401))
    scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "https://accounts.example.test/authorize?state=s",
    }))
    start()
    await settle()

    const signingIn = client?.signIn("google", "/dhcw/families")
    expect(state()).toEqual({ status: "connecting" })
    await signingIn

    expect(scripted.calls.at(-1)).toEqual({
      method: "POST",
      path: "/auth/sign-in",
      options: {
        access: "public",
        body: { provider: "google", returnPath: "/dhcw/families" },
      },
    })
    expect(navigate).toHaveBeenCalledWith(
      "https://accounts.example.test/authorize?state=s",
    )
  })

  // Which addresses are safe is `safeAuthorizationUrl`'s, held in `authorization-url.test.ts`;
  // this holds its wiring: the provider chosen is checked, and a refusal leaves for nowhere.
  it("checks the address against the provider chosen: loopback http is the local mock's alone (D14)", async () => {
    scripted.on("GET", "/me", refusal(401))
    scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    start()
    await settle()

    await client?.signIn("google")

    expect(navigate).not.toHaveBeenCalled()
    expect(state()).toEqual({ status: "error", error: "sign-in-failed" })
  })

  it.each<[string, Answer]>([
    ["ready", refusal(401)],
    ["error", networkFailure],
  ])(
    "connect() from %s, with no session to sign in to again, leaves for the sign-in page (STY-123)",
    async (from, check) => {
      scripted.on("GET", "/me", check)
      scripted.on("GET", "/auth/providers", () => ({
        providers: [MOCK_PROVIDER],
      }))
      start()
      await settle()
      expect(state().status).toBe(from)

      client?.connect()
      await settle()

      expect(navigate).toHaveBeenCalledWith("#/sign-in")
      expect(scripted.calls.map(({ path }) => path)).not.toContain(
        "/auth/sign-in",
      )
      expect(state().status).toBe(from)
    },
  )

  it("connect() from expired signs in again with the session's provider while the API enables it (STY-123)", async () => {
    scripted.on("GET", "/auth/providers", () => ({
      providers: [GOOGLE_PROVIDER, MOCK_PROVIDER],
    }))
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))

    client?.connect()
    expect(state()).toEqual({ status: "connecting" })
    await settle()

    expect(scripted.calls.at(-1)?.options.body).toEqual({
      provider: "local_mock",
    })
    expect(navigate).toHaveBeenCalledWith("http://127.0.0.1:8010/authorize")
  })

  it.each<[string, Answer]>([
    ["no longer enables it", () => ({ providers: [GOOGLE_PROVIDER] })],
    ["couldn't say", networkFailure],
  ])(
    "connect() from expired leaves for the sign-in page when the API %s (STY-123)",
    async (_name, providers) => {
      scripted.on("GET", "/auth/providers", providers)
      await startConnected()
      client?.reportUnauthenticated()

      client?.connect()
      await settle()

      expect(navigate).toHaveBeenCalledWith("#/sign-in")
      expect(scripted.calls.map(({ path }) => path)).not.toContain(
        "/auth/sign-in",
      )
      expect(state()).toEqual(expired())
    },
  )

  it("moves to error when the sign-in can't start", async () => {
    scripted.on("GET", "/me", refusal(401))
    scripted.on("POST", "/auth/sign-in", refusal(503))
    start()
    await settle()

    await client?.signIn("local_mock")

    expect(state()).toEqual({ status: "error", error: "sign-in-failed" })
  })

  it("checks the session again when the page comes back from the back-forward cache while connecting", async () => {
    scripted.on("GET", "/me", refusal(401), () => me())
    scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    start()
    await settle()
    await client?.signIn("local_mock")

    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    )
    await settle()

    expect(state().status).toBe("connected")
  })

  it("still leaves for the provider when a session check started before the sign-in answers last", async () => {
    scripted.on("GET", "/me", refusal(401))
    start()
    await settle()
    const check = deferred()
    scripted.on("GET", "/me", check.answer)
    const signIn = deferred()
    scripted.on("POST", "/auth/sign-in", signIn.answer)

    const checking = client?.refreshSession()
    await settle()
    const signingIn = client?.signIn("local_mock")
    await settle()
    check.settle(refusal(401))
    await checking
    signIn.settle(() => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    await signingIn

    expect(navigate).toHaveBeenCalledWith("http://127.0.0.1:8010/authorize")
  })

  it("returns to ready, with nothing to confirm, when the page comes back from the provider unsigned (401)", async () => {
    scripted.on("GET", "/me", refusal(401))
    scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    start()
    await settle()
    await client?.signIn("local_mock")

    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    )
    await settle()

    expect(state()).toEqual({ status: "ready" })
  })

  it("returns to expired, its data kept, when a reconnect comes back from the provider unsigned (401)", async () => {
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("GET", "/me", refusal(401))
    scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    await client?.signIn("local_mock")

    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    )
    await settle()

    expect(state()).toEqual(expired())
    expect(onSignOut).not.toHaveBeenCalled()
  })
})

/** An API refusal with `code`, as the HTTP client rejects with it. */
function refusedWith(status: number, code: ErrorCode): Answer {
  return () => {
    throw new ApiError(status === 404 ? "not-found" : "unknown", {
      status,
      code,
      retryable: status >= 500 || code === "auth.provider_unavailable",
    })
  }
}

const INVITATION_TOKEN = "kT3v0q-invitation-token-for-tests_0123456789"

const LOOKUP_ANSWER = {
  tenant: {
    slug: "dhcw",
    name: { en: "Digital Health and Care Wales", cy: null },
  },
  invitedByKind: "person",
  invitedByDisplayName: "Gareth Davies",
  role: { name: "Product Lead", systemKey: "product_lead" },
  provider: "google",
  expiresAt: "2026-12-17T09:00:00Z",
} as const

describe("createApiAuthClient: looking up an invitation (STY-112 S1, D15)", () => {
  it("posts the token in the body, as a public call that is no activity, and answers its preview", async () => {
    scripted.on("GET", "/me", refusal(401))
    scripted.on("POST", "/invitations/lookup", () => LOOKUP_ANSWER)
    start()
    await settle()
    const { signal } = new AbortController()

    const preview = await client?.lookupInvitation(INVITATION_TOKEN, {
      signal,
    })

    expect(scripted.calls.at(-1)).toEqual({
      method: "POST",
      path: "/invitations/lookup",
      options: {
        access: "public",
        activity: false,
        body: { token: INVITATION_TOKEN },
        signal,
      },
    })
    expect(preview).toEqual({
      tenant: {
        slug: "dhcw",
        name: { en: "Digital Health and Care Wales", cy: "" },
      },
      invitedBy: "Gareth Davies",
      role: { name: "Product Lead", systemKey: "product_lead" },
      provider: "google",
      expiresAt: Date.parse("2026-12-17T09:00:00Z"),
    })
    expect(state()).toEqual({ status: "ready" })
  })

  it("names no inviter for a platform job's invitation (STY-112 D6)", async () => {
    scripted.on("GET", "/me", refusal(401))
    scripted.on("POST", "/invitations/lookup", () => ({
      ...LOOKUP_ANSWER,
      invitedByKind: "platform_job",
      invitedByDisplayName: null,
    }))
    start()
    await settle()

    const preview = await client?.lookupInvitation(INVITATION_TOKEN)

    expect(preview?.invitedBy).toBeNull()
  })

  it.each(["", "x".repeat(257)])(
    "refuses a token the API could never hold (%j) as not found, without sending it (STY-112 D11)",
    async (token) => {
      scripted.on("GET", "/me", refusal(401))
      start()
      await settle()
      const sent = scripted.calls.length

      const lookup = client?.lookupInvitation(token)

      await expect(lookup).rejects.toMatchObject({ kind: "not-found" })
      await expect(lookup).rejects.toBeInstanceOf(AppError)
      expect(scripted.calls).toHaveLength(sent)
    },
  )

  it("rejects with the API's refusal, leaving a connected session as it was", async () => {
    const connectedClient = await startConnected()
    const before = connectedClient.getSnapshot()
    scripted.on(
      "POST",
      "/invitations/lookup",
      refusedWith(404, "invitation.unavailable"),
    )

    await expect(
      connectedClient.lookupInvitation(INVITATION_TOKEN),
    ).rejects.toMatchObject({ kind: "not-found" })
    expect(connectedClient.getSnapshot()).toBe(before)
  })
})

describe("createApiAuthClient: accepting an invitation (STY-112 S2, D14, D15)", () => {
  const SAFE_ADDRESS = "https://accounts.example.test/authorize?state=r"

  it("posts a redeeming sign-in with the token in the body, then lets held work go and leaves, the session untouched", async () => {
    const connectedClient = await startConnected()
    const before = connectedClient.getSnapshot()
    scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: SAFE_ADDRESS,
    }))
    const order: string[] = []
    const beforeLeave = vi.fn(() => {
      order.push("beforeLeave")
    })
    navigate.mockImplementation(() => {
      order.push("navigate")
    })

    const outcome = await connectedClient.redeemInvitation({
      provider: "google",
      token: INVITATION_TOKEN,
      returnPath: "/dhcw/",
      beforeLeave,
    })

    expect(outcome).toBe("redirecting")
    expect(scripted.calls.at(-1)).toEqual({
      method: "POST",
      path: "/auth/sign-in",
      options: {
        access: "public",
        body: {
          provider: "google",
          purpose: "redeem",
          invitationToken: INVITATION_TOKEN,
          returnPath: "/dhcw/",
        },
      },
    })
    expect(navigate).toHaveBeenCalledWith(SAFE_ADDRESS)
    expect(order).toEqual(["beforeLeave", "navigate"])
    expect(connectedClient.getSnapshot()).toBe(before)
  })

  it.each<[string, Answer]>([
    ["invitation.unavailable", refusedWith(404, "invitation.unavailable")],
    [
      "auth.provider_not_enabled",
      refusedWith(400, "auth.provider_not_enabled"),
    ],
  ])(
    "answers unavailable for %s, staying put with held work kept (D14)",
    async (_code, answer) => {
      scripted.on("GET", "/me", refusal(401))
      scripted.on("POST", "/auth/sign-in", answer)
      start()
      await settle()
      const beforeLeave = vi.fn()

      const outcome = await client?.redeemInvitation({
        provider: "google",
        token: INVITATION_TOKEN,
        returnPath: "/dhcw/",
        beforeLeave,
      })

      expect(outcome).toBe("unavailable")
      expect(beforeLeave).not.toHaveBeenCalled()
      expect(navigate).not.toHaveBeenCalled()
      expect(state()).toEqual({ status: "ready" })
    },
  )

  it("neither lets held work go nor leaves once its caller lets the attempt go while the API answers (D15)", async () => {
    const connectedClient = await startConnected()
    const attempt = new AbortController()
    scripted.on("POST", "/auth/sign-in", () => {
      attempt.abort()
      return { authorizationUrl: SAFE_ADDRESS }
    })
    const beforeLeave = vi.fn()

    const redeeming = connectedClient.redeemInvitation({
      provider: "google",
      token: INVITATION_TOKEN,
      returnPath: "/dhcw/",
      beforeLeave,
      signal: attempt.signal,
    })

    await expect(redeeming).rejects.toThrow()
    expect(scripted.calls.at(-1)?.options).toMatchObject({
      signal: attempt.signal,
    })
    expect(beforeLeave).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it("answers unavailable for a token the API could never hold, without sending it (D11)", async () => {
    scripted.on("GET", "/me", refusal(401))
    start()
    await settle()
    const sent = scripted.calls.length

    const outcome = await client?.redeemInvitation({
      provider: "google",
      token: "",
      returnPath: "/dhcw/",
    })

    expect(outcome).toBe("unavailable")
    expect(scripted.calls).toHaveLength(sent)
  })

  it.each<[string, Answer]>([
    ["the network", networkFailure],
    ["a server error", refusal(503)],
    [
      "auth.provider_unavailable",
      refusedWith(503, "auth.provider_unavailable"),
    ],
    [
      "an address the editor may not leave for",
      () => ({ authorizationUrl: "http://accounts.example.test/authorize" }),
    ],
  ])(
    "rejects with an AppError on %s, never letting held work go nor leaving (D14, D15)",
    async (_cause, answer) => {
      const connectedClient = await startConnected()
      const before = connectedClient.getSnapshot()
      scripted.on("POST", "/auth/sign-in", answer)
      const beforeLeave = vi.fn()

      const redeeming = connectedClient.redeemInvitation({
        provider: "google",
        token: INVITATION_TOKEN,
        returnPath: "/dhcw/",
        beforeLeave,
      })

      await expect(redeeming).rejects.toBeInstanceOf(AppError)
      expect(beforeLeave).not.toHaveBeenCalled()
      expect(navigate).not.toHaveBeenCalled()
      expect(connectedClient.getSnapshot()).toBe(before)
    },
  )
})

describe("createApiAuthClient: extending (D10)", () => {
  it("connect() extends a connected session, asserting the person", async () => {
    await startConnected()
    scripted.on("POST", "/auth/extend", () => ({
      idleExpiresAt: iso(NOW + 70 * MINUTE),
      absoluteExpiresAt: iso(ABSOLUTE_EXPIRES_AT),
    }))

    client?.connect()
    await settle()

    expect(scripted.calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/auth/extend",
      options: { access: "signed-in" },
    })
    expect(state()).toMatchObject({
      status: "connected",
      expiresAt: NOW + 70 * MINUTE,
      session: { idleExpiresAt: NOW + 70 * MINUTE },
    })
    expect(state()).not.toHaveProperty("lastError")
  })

  it("keeps the session with session-check-failed when the API can't be reached", async () => {
    await startConnected()
    scripted.on("POST", "/auth/extend", networkFailure)

    await client?.extendSession()

    expect(state()).toMatchObject({
      status: "connected",
      expiresAt: IDLE_EXPIRES_AT,
      lastError: "session-check-failed",
    })
  })

  it("expires the session when the API says it has ended (401)", async () => {
    await startConnected()
    scripted.on("POST", "/auth/extend", refusal(401))

    await client?.extendSession()

    expect(state()).toEqual(expired())
    expect(client?.personId()).toBe(PERSON_ID)
  })

  it("slides the idle expiry on activity, at most once a minute, never past the absolute expiry (D10)", async () => {
    await startConnected()

    vi.setSystemTime(NOW + 30 * MINUTE)
    client?.noteActivity()
    expect(state()).toMatchObject({ expiresAt: NOW + 90 * MINUTE })

    vi.setSystemTime(NOW + 30 * MINUTE + 59_000)
    client?.noteActivity()
    expect(state()).toMatchObject({ expiresAt: NOW + 90 * MINUTE })

    vi.setSystemTime(ABSOLUTE_EXPIRES_AT - 10 * MINUTE)
    client?.noteActivity()
    expect(state()).toMatchObject({
      expiresAt: ABSOLUTE_EXPIRES_AT,
      session: { idleExpiresAt: ABSOLUTE_EXPIRES_AT },
    })
  })

  it("takes an extension the API granted, though the local timer expired the session meanwhile (D14)", async () => {
    await startConnected()
    const extend = deferred()
    scripted.on("POST", "/auth/extend", extend.answer)

    const extending = client?.extendSession()
    await settle()
    await vi.advanceTimersByTimeAsync(IDLE_EXPIRES_AT - NOW)
    expect(state().status).toBe("expired")
    extend.settle(() => ({
      idleExpiresAt: iso(IDLE_EXPIRES_AT + 60 * MINUTE),
      absoluteExpiresAt: iso(ABSOLUTE_EXPIRES_AT),
    }))
    await extending

    expect(state()).toMatchObject({
      status: "connected",
      expiresAt: IDLE_EXPIRES_AT + 60 * MINUTE,
      session: { personId: PERSON_ID },
    })
  })

  it("counts none of its own session calls as activity: each sets the expiry itself, or ends the session", async () => {
    await startConnected()
    scripted.on("POST", "/auth/extend", () => ({
      idleExpiresAt: iso(IDLE_EXPIRES_AT),
      absoluteExpiresAt: iso(ABSOLUTE_EXPIRES_AT),
    }))
    scripted.on("POST", "/auth/sign-out", () => ({ status: "ok" }))

    await client?.extendSession()
    await client?.signOut()

    expect(
      scripted.calls.filter((call) => call.options.activity !== false),
    ).toEqual([])
  })

  it("drops a failure a slide outlives, and publishes nothing once capped at the absolute expiry", async () => {
    await startConnected()
    scripted.on("POST", "/auth/sign-out", networkFailure)
    await client?.signOut()
    expect(state()).toMatchObject({ lastError: "sign-out-failed" })

    vi.setSystemTime(ABSOLUTE_EXPIRES_AT - 30 * MINUTE)
    client?.noteActivity()
    expect(state()).toMatchObject({ expiresAt: ABSOLUTE_EXPIRES_AT })
    expect(state()).not.toHaveProperty("lastError")

    const capped = state()
    vi.setSystemTime(ABSOLUTE_EXPIRES_AT - 20 * MINUTE)
    client?.noteActivity()
    expect(state()).toBe(capped)
  })

  it.each<[string, () => Promise<void> | undefined]>([
    [
      "a session check",
      () => {
        scripted.on("GET", "/me", refusal(401))
        return client?.refreshSession()
      },
    ],
    [
      "the data source",
      () => {
        client?.reportUnauthenticated()
        return undefined
      },
    ],
  ])(
    "lets no later extension undo a 401 from %s, which proves the session ended (D14)",
    async (_name, refuse) => {
      await startConnected()
      const extend = deferred()
      scripted.on("POST", "/auth/extend", extend.answer)

      const extending = client?.extendSession()
      await settle()
      await refuse()
      expect(state().status).toBe("expired")
      extend.settle(() => ({
        idleExpiresAt: iso(IDLE_EXPIRES_AT + 60 * MINUTE),
        absoluteExpiresAt: iso(ABSOLUTE_EXPIRES_AT),
      }))
      await extending

      expect(state()).toEqual(expired())
    },
  )
})

describe("createApiAuthClient: expiry (D10, D14)", () => {
  it("expires at expiresAt, keeping the person it confirmed (D13)", async () => {
    await startConnected()

    await vi.advanceTimersByTimeAsync(IDLE_EXPIRES_AT - NOW - 1)
    expect(state().status).toBe("connected")
    await vi.advanceTimersByTimeAsync(1)

    expect(state()).toEqual(expired())
    expect(client?.personId()).toBe(PERSON_ID)
  })

  it("checks the clock at once when the tab becomes visible, before the API answers", async () => {
    await startConnected()
    scripted.on("GET", "/me", deferred().answer)

    vi.setSystemTime(IDLE_EXPIRES_AT)
    document.dispatchEvent(new Event("visibilitychange"))

    expect(state()).toEqual(expired())
  })

  it("expires a connected session the data source refused", async () => {
    await startConnected()

    client?.reportUnauthenticated()

    expect(state()).toEqual(expired())
  })

  it.each([
    ["a network failure", networkFailure],
    ["a 5xx", refusal(503)],
  ])(
    "keeps an expired session expired, with session-check-failed, after %s",
    async (_name, answer) => {
      await startConnected()
      client?.reportUnauthenticated()
      scripted.on("GET", "/me", answer)

      await client?.refreshSession()

      expect(state()).toEqual(expired("session-check-failed"))
    },
  )

  it("keeps an expired session expired when a check finds nobody (401)", async () => {
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("GET", "/me", refusal(401))

    await client?.refreshSession()

    expect(state()).toEqual(expired())
  })

  it("drops a failure an expired session carried when a check reaches the API and finds nobody (401)", async () => {
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("GET", "/me", networkFailure, refusal(401))
    await client?.refreshSession()
    expect(state()).toMatchObject({ lastError: "session-check-failed" })

    await client?.refreshSession()

    expect(state()).toEqual(expired())
  })
})

describe("createApiAuthClient: signing out (D3, D9)", () => {
  it.each([
    [
      "disconnect()",
      "/auth/sign-out",
      (c: ApiAuthClientHandle) => {
        c.disconnect()
      },
    ],
    [
      "signOut()",
      "/auth/sign-out",
      (c: ApiAuthClientHandle) => {
        void c.signOut()
      },
    ],
    [
      "signOutAll()",
      "/auth/sign-out-all",
      (c: ApiAuthClientHandle) => {
        void c.signOutAll()
      },
    ],
  ])(
    "%s posts %s, then forgets the person and its data",
    async (_name, path, act) => {
      const connected = await startConnected()
      scripted.on("POST", path, () => ({ status: "ok" }))

      act(connected)
      await settle()

      expect(scripted.calls.at(-1)).toMatchObject({
        method: "POST",
        path,
        options: { access: "signed-in" },
      })
      expect(state()).toEqual({ status: "ready" })
      expect(client?.personId()).toBeNull()
      expect(onSignOut).toHaveBeenCalledOnce()
    },
  )

  it("treats a 401 as signed out, from an expired session too", async () => {
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("POST", "/auth/sign-out", refusal(401))

    await client?.signOut()

    expect(state()).toEqual({ status: "ready" })
    expect(onSignOut).toHaveBeenCalledOnce()
  })

  it("signs this tab out on a 401 to sign out everywhere, never saying the others ended (STY-109 S3)", async () => {
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("POST", "/auth/sign-out-all", refusal(401))

    await client?.signOutAll()

    expect(state()).toEqual({
      status: "ready",
      lastError: "sign-out-all-incomplete",
    })
    expect(client?.personId()).toBeNull()
    expect(onSignOut).toHaveBeenCalledOnce()
  })

  it.each([
    ["a network failure", networkFailure],
    ["a 5xx", refusal(500)],
  ])(
    "keeps a connected session with sign-out-failed after %s (D9)",
    async (_name, answer) => {
      await startConnected()
      scripted.on("POST", "/auth/sign-out", answer)

      await client?.signOut()

      expect(state()).toMatchObject({
        status: "connected",
        lastError: "sign-out-failed",
      })
      expect(client?.personId()).toBe(PERSON_ID)
      expect(onSignOut).not.toHaveBeenCalled()
    },
  )

  it("keeps an expired session expired, with sign-out-failed, when the API can't be reached", async () => {
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("POST", "/auth/sign-out", networkFailure)

    await client?.signOut()

    expect(state()).toEqual(expired("sign-out-failed"))
  })

  it("ignores a session check that answers after a sign-out", async () => {
    await startConnected()
    let answerCheck: (value: MeResponse) => void = () => undefined
    scripted.on(
      "GET",
      "/me",
      () =>
        new Promise<MeResponse>((resolve) => {
          answerCheck = resolve
        }),
    )
    scripted.on("POST", "/auth/sign-out", () => ({ status: "ok" }))

    const check = client?.refreshSession()
    await settle()
    await client?.signOut()
    answerCheck(me())
    await check

    expect(state()).toEqual({ status: "ready" })
  })
})

describe("createApiAuthClient: checking again as the tab comes back (STY-109 D9)", () => {
  const COOLDOWN_MS = 3_000

  function meChecks(): number {
    return scripted.calls.filter((call) => call.path === "/me").length
  }

  const comebacks: [string, () => void][] = [
    [
      "becomes visible",
      () => {
        document.dispatchEvent(new Event("visibilitychange"))
      },
    ],
    [
      "regains focus",
      () => {
        window.dispatchEvent(new FocusEvent("focus"))
      },
    ],
    [
      "comes back from the back-forward cache",
      () => {
        window.dispatchEvent(
          new PageTransitionEvent("pageshow", { persisted: true }),
        )
      },
    ],
  ]

  // An expired tab still knows its person: its check is what finds another tab's sign-in.
  const knowingAPerson: [string, () => Promise<void>][] = [
    [
      "connected",
      async () => {
        await startConnected()
      },
    ],
    [
      "expired",
      async () => {
        await startConnected()
        client?.reportUnauthenticated()
      },
    ],
  ]

  describe.each(knowingAPerson)(
    "while it knows a person, %s",
    (_session, startFrom) => {
      it.each(comebacks)(
        "asks who is signed in when the tab %s",
        async (_name, comeBack) => {
          await startFrom()
          await vi.advanceTimersByTimeAsync(COOLDOWN_MS)
          const checks = meChecks()

          comeBack()
          await settle()

          expect(meChecks()).toBe(checks + 1)
        },
      )
    },
  )

  it("asks nothing while it knows no person", async () => {
    scripted.on("GET", "/me", refusal(401))
    start()
    await settle()
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS)

    for (const [, comeBack] of comebacks) comeBack()
    await settle()

    expect(meChecks()).toBe(1)
  })

  it("asks once while a check is under way, and again only after a short cooldown", async () => {
    await startConnected()
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS)
    const check = deferred()
    scripted.on("GET", "/me", check.answer)

    window.dispatchEvent(new FocusEvent("focus"))
    document.dispatchEvent(new Event("visibilitychange"))
    await settle()
    expect(meChecks()).toBe(2)
    check.settle(() => me())
    await settle()

    window.dispatchEvent(new FocusEvent("focus"))
    await settle()
    expect(meChecks()).toBe(2)

    await vi.advanceTimersByTimeAsync(COOLDOWN_MS)
    window.dispatchEvent(new FocusEvent("focus"))
    await settle()
    expect(meChecks()).toBe(3)
  })

  it("stops listening once disposed", async () => {
    await startConnected()
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS)
    const checks = meChecks()
    client?.dispose()

    for (const [, comeBack] of comebacks) comeBack()
    await settle()

    expect(meChecks()).toBe(checks)
  })
})

describe("createApiAuthClient: another person (D8, D13)", () => {
  it("signs the tab out once, however often a mismatch is reported (STY-109 D9)", async () => {
    await startConnected()
    client?.notePersonMismatch()
    const signedOut = state()

    client?.notePersonMismatch()
    scripted.on("GET", "/me", () => me({ personId: OTHER_PERSON_ID }))
    await client?.refreshSession()

    expect(state()).toBe(signedOut)
    expect(onSignOut).toHaveBeenCalledOnce()
  })

  it("treats the tab as signed out when a call asserts the wrong person", async () => {
    await startConnected()
    scripted.on("POST", "/auth/extend", refusal(409, "auth.person_mismatch"))

    await client?.extendSession()

    expect(state()).toEqual({ status: "ready", lastError: "person-mismatch" })
    expect(onSignOut).toHaveBeenCalledOnce()
    // Kept, so the tab keeps refusing the other person's session.
    expect(client?.personId()).toBe(PERSON_ID)
  })

  it("never publishes another person's session from a check, however often it checks", async () => {
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("GET", "/me", () => me({ personId: OTHER_PERSON_ID }))
    const states: AuthState[] = []
    client?.subscribe(() => states.push(state()))

    await client?.refreshSession()
    await client?.refreshSession()

    expect(states.some((each) => each.status === "connected")).toBe(false)
    expect(state()).toEqual({ status: "ready", lastError: "person-mismatch" })
    expect(client?.personId()).toBe(PERSON_ID)
    expect(onSignOut).toHaveBeenCalledOnce()
  })

  it("carries on when a check finds the same person again, signed in again in another tab", async () => {
    await startConnected()
    client?.reportUnauthenticated()
    scripted.on("GET", "/me", () => me())

    await client?.refreshSession()

    expect(state().status).toBe("connected")
    expect(apiSessionOf(state())?.personId).toBe(PERSON_ID)
    expect(onSignOut).not.toHaveBeenCalled()
  })

  it("keeps the session with session-check-failed when a check of a connected session fails", async () => {
    await startConnected()
    scripted.on("GET", "/me", networkFailure)

    await client?.refreshSession()

    expect(state()).toMatchObject({
      status: "connected",
      lastError: "session-check-failed",
    })
  })

  it("keeps a tab another person signed out signed out, when a later check finds nobody (401)", async () => {
    await startConnected()
    client?.notePersonMismatch()
    scripted.on("GET", "/me", refusal(401))

    await client?.refreshSession()

    expect(state()).toEqual({ status: "ready", lastError: "person-mismatch" })
  })
})
