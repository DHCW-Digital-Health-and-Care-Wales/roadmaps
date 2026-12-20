import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { apiSessionOf } from "@/domain/auth/auth-client"
import {
  GOOGLE_PROVIDER,
  MOCK_PROVIDER,
} from "@/domain/auth/testing/test-api-session"
import { AppError } from "@/lib/errors"

import {
  ABSOLUTE_EXPIRES_AT,
  createApiAuthHarness,
  deferred,
  expired,
  IDLE_EXPIRES_AT,
  iso,
  me,
  MINUTE,
  networkFailure,
  NOW,
  PERSON_ID,
  refusal,
  settle,
  SIGNED_IN_AT,
  type Answer,
} from "./testing/api-auth-harness"

const harness = createApiAuthHarness()

beforeEach(() => {
  harness.reset()
})

afterEach(() => {
  harness.dispose()
})

describe("createApiAuthClient: the session check on start (S2)", () => {
  it("asks who is signed in and holds the session, with no token", async () => {
    await harness.startConnected()

    expect(harness.client?.mode).toBe("api")
    expect(harness.state()).toEqual({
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
    expect(harness.client?.personId()).toBe(PERSON_ID)
  })

  it("holds a tenant with no Welsh name as the domain's empty Welsh", async () => {
    harness.scripted.on("GET", "/me", () =>
      me({
        memberships: me().memberships.map((membership) => ({
          ...membership,
          name: { ...membership.name, cy: null },
        })),
      }),
    )
    harness.start()
    await settle()

    expect(apiSessionOf(harness.state())?.memberships[0]?.name).toEqual({
      en: "Digital Health and Care Wales",
      cy: "",
    })
  })

  it("caps expiresAt at the absolute expiry", async () => {
    harness.scripted.on("GET", "/me", () =>
      me({
        session: {
          ...me().session,
          absoluteExpiresAt: iso(NOW + 30 * MINUTE),
        },
      }),
    )
    harness.start()
    await settle()

    expect(harness.state()).toMatchObject({ expiresAt: NOW + 30 * MINUTE })
  })

  it("starts initializing, then is ready when nobody is signed in (401)", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.start()

    expect(harness.state()).toEqual({ status: "initializing" })
    await settle()
    expect(harness.state()).toEqual({ status: "ready" })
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
    harness.scripted.on("GET", "/me", answer)
    harness.start()
    await settle()

    expect(harness.state()).toEqual({
      status: "error",
      error: "session-check-failed",
    })
  })
})

describe("createApiAuthClient: the enabled providers (STY-123 S1)", () => {
  it("asks for them on start, beside the session check, as a public read", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("GET", "/auth/providers", () => ({
      providers: [GOOGLE_PROVIDER, MOCK_PROVIDER],
    }))
    harness.start()

    expect(harness.client?.getProviders()).toEqual({ status: "loading" })
    expect(
      harness.scripted.calls.map(({ method, path }) => `${method} ${path}`),
    ).toEqual(["GET /me", "GET /auth/providers"])
    expect(harness.scripted.calls[1]?.options).toEqual({
      access: "public",
      activity: false,
    })
    await settle()

    expect(harness.client?.getProviders()).toEqual({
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
      harness.scripted.on("GET", "/auth/providers", answer)
      await harness.startConnected()

      expect(harness.client?.getProviders()).toEqual({ status: "unavailable" })
      expect(harness.state().status).toBe("connected")
      expect(harness.state()).not.toHaveProperty("lastError")
    },
  )

  it("asks again when refreshed, telling its listeners", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("GET", "/auth/providers", networkFailure, () => ({
      providers: [GOOGLE_PROVIDER],
    }))
    harness.start()
    await settle()
    expect(harness.client?.getProviders()).toEqual({ status: "unavailable" })
    const listener = vi.fn()
    harness.client?.subscribeProviders(listener)

    const refreshing = harness.client?.refreshProviders()
    expect(harness.client?.getProviders()).toEqual({ status: "loading" })
    await refreshing

    expect(harness.client?.getProviders()).toEqual({
      status: "loaded",
      providers: [GOOGLE_PROVIDER],
    })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it("keeps the latest answer when an earlier read answers last", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    const first = deferred()
    harness.scripted.on("GET", "/auth/providers", first.answer, () => ({
      providers: [MOCK_PROVIDER],
    }))
    harness.start()
    await settle()

    await harness.client?.refreshProviders()
    first.settle(networkFailure)
    await settle()

    expect(harness.client?.getProviders()).toEqual({
      status: "loaded",
      providers: [MOCK_PROVIDER],
    })
  })
})

describe("createApiAuthClient: signing in (S2, D14)", () => {
  it("posts the provider chosen and the path to come back to, and leaves for the address returned (STY-109 D14, STY-123)", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "https://accounts.example.test/authorize?state=s",
    }))
    harness.start()
    await settle()

    const signingIn = harness.client?.signIn("google", "/dhcw/families")
    expect(harness.state()).toEqual({ status: "connecting" })
    await signingIn

    expect(harness.scripted.calls.at(-1)).toEqual({
      method: "POST",
      path: "/auth/sign-in",
      options: {
        access: "public",
        body: { provider: "google", returnPath: "/dhcw/families" },
      },
    })
    expect(harness.navigate).toHaveBeenCalledWith(
      "https://accounts.example.test/authorize?state=s",
    )
  })

  // Which addresses are safe is `safeAuthorizationUrl`'s, held in `authorization-url.test.ts`;
  // this holds its wiring: the provider chosen is checked, and a refusal leaves for nowhere.
  it("checks the address against the provider chosen: loopback http is the local mock's alone (D14)", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    harness.start()
    await settle()

    await harness.client?.signIn("google")

    expect(harness.navigate).not.toHaveBeenCalled()
    expect(harness.state()).toEqual({
      status: "error",
      error: "sign-in-failed",
    })
  })

  it.each<[string, Answer]>([
    ["ready", refusal(401)],
    ["error", networkFailure],
  ])(
    "connect() from %s, with no session to sign in to again, leaves for the sign-in page (STY-123)",
    async (from, check) => {
      harness.scripted.on("GET", "/me", check)
      harness.scripted.on("GET", "/auth/providers", () => ({
        providers: [MOCK_PROVIDER],
      }))
      harness.start()
      await settle()
      expect(harness.state().status).toBe(from)

      harness.client?.connect()
      await settle()

      expect(harness.navigate).toHaveBeenCalledWith("#/sign-in")
      expect(harness.scripted.calls.map(({ path }) => path)).not.toContain(
        "/auth/sign-in",
      )
      expect(harness.state().status).toBe(from)
    },
  )

  it("connect() from expired signs in again with the session's provider while the API enables it (STY-123)", async () => {
    harness.scripted.on("GET", "/auth/providers", () => ({
      providers: [GOOGLE_PROVIDER, MOCK_PROVIDER],
    }))
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))

    harness.client?.connect()
    expect(harness.state()).toEqual({ status: "connecting" })
    await settle()

    expect(harness.scripted.calls.at(-1)?.options.body).toEqual({
      provider: "local_mock",
    })
    expect(harness.navigate).toHaveBeenCalledWith(
      "http://127.0.0.1:8010/authorize",
    )
  })

  it.each<[string, Answer]>([
    ["no longer enables it", () => ({ providers: [GOOGLE_PROVIDER] })],
    ["couldn't say", networkFailure],
  ])(
    "connect() from expired leaves for the sign-in page when the API %s (STY-123)",
    async (_name, providers) => {
      harness.scripted.on("GET", "/auth/providers", providers)
      await harness.startConnected()
      harness.client?.reportUnauthenticated()

      harness.client?.connect()
      await settle()

      expect(harness.navigate).toHaveBeenCalledWith("#/sign-in")
      expect(harness.scripted.calls.map(({ path }) => path)).not.toContain(
        "/auth/sign-in",
      )
      expect(harness.state()).toEqual(expired())
    },
  )

  it("moves to error when the sign-in can't start", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("POST", "/auth/sign-in", refusal(503))
    harness.start()
    await settle()

    await harness.client?.signIn("local_mock")

    expect(harness.state()).toEqual({
      status: "error",
      error: "sign-in-failed",
    })
  })

  it("checks the session again when the page comes back from the back-forward cache while connecting", async () => {
    harness.scripted.on("GET", "/me", refusal(401), () => me())
    harness.scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    harness.start()
    await settle()
    await harness.client?.signIn("local_mock")

    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    )
    await settle()

    expect(harness.state().status).toBe("connected")
  })

  it("still leaves for the provider when a session check started before the sign-in answers last", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.start()
    await settle()
    const check = deferred()
    harness.scripted.on("GET", "/me", check.answer)
    const signIn = deferred()
    harness.scripted.on("POST", "/auth/sign-in", signIn.answer)

    const checking = harness.client?.refreshSession()
    await settle()
    const signingIn = harness.client?.signIn("local_mock")
    await settle()
    check.settle(refusal(401))
    await checking
    signIn.settle(() => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    await signingIn

    expect(harness.navigate).toHaveBeenCalledWith(
      "http://127.0.0.1:8010/authorize",
    )
  })

  it("returns to ready, with nothing to confirm, when the page comes back from the provider unsigned (401)", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    harness.start()
    await settle()
    await harness.client?.signIn("local_mock")

    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    )
    await settle()

    expect(harness.state()).toEqual({ status: "ready" })
  })

  it("returns to expired, its data kept, when a reconnect comes back from the provider unsigned (401)", async () => {
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: "http://127.0.0.1:8010/authorize",
    }))
    await harness.client?.signIn("local_mock")

    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    )
    await settle()

    expect(harness.state()).toEqual(expired())
    expect(harness.onSignOut).not.toHaveBeenCalled()
  })
})
