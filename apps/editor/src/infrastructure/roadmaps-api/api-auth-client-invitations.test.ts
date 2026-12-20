import type { ErrorCode } from "@roadmaps/api-types"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { AppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import {
  createApiAuthHarness,
  networkFailure,
  refusal,
  settle,
  type Answer,
} from "./testing/api-auth-harness"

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

const harness = createApiAuthHarness()

beforeEach(() => {
  harness.reset()
})

afterEach(() => {
  harness.dispose()
})

describe("createApiAuthClient: looking up an invitation (STY-112 S1, D15)", () => {
  it("posts the token in the body, as a public call that is no activity, and answers its preview", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("POST", "/invitations/lookup", () => LOOKUP_ANSWER)
    harness.start()
    await settle()
    const { signal } = new AbortController()

    const preview = await harness.client?.lookupInvitation(INVITATION_TOKEN, {
      signal,
    })

    expect(harness.scripted.calls.at(-1)).toEqual({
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
    expect(harness.state()).toEqual({ status: "ready" })
  })

  it("names no inviter for a platform job's invitation (STY-112 D6)", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.scripted.on("POST", "/invitations/lookup", () => ({
      ...LOOKUP_ANSWER,
      invitedByKind: "platform_job",
      invitedByDisplayName: null,
    }))
    harness.start()
    await settle()

    const preview = await harness.client?.lookupInvitation(INVITATION_TOKEN)

    expect(preview?.invitedBy).toBeNull()
  })

  it.each(["", "x".repeat(257)])(
    "refuses a token the API could never hold (%j) as not found, without sending it (STY-112 D11)",
    async (token) => {
      harness.scripted.on("GET", "/me", refusal(401))
      harness.start()
      await settle()
      const sent = harness.scripted.calls.length

      const lookup = harness.client?.lookupInvitation(token)

      await expect(lookup).rejects.toMatchObject({ kind: "not-found" })
      await expect(lookup).rejects.toBeInstanceOf(AppError)
      expect(harness.scripted.calls).toHaveLength(sent)
    },
  )

  it("rejects with the API's refusal, leaving a connected session as it was", async () => {
    const connectedClient = await harness.startConnected()
    const before = connectedClient.getSnapshot()
    harness.scripted.on(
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
    const connectedClient = await harness.startConnected()
    const before = connectedClient.getSnapshot()
    harness.scripted.on("POST", "/auth/sign-in", () => ({
      authorizationUrl: SAFE_ADDRESS,
    }))
    const order: string[] = []
    const beforeLeave = vi.fn(() => {
      order.push("beforeLeave")
    })
    harness.navigate.mockImplementation(() => {
      order.push("navigate")
    })

    const outcome = await connectedClient.redeemInvitation({
      provider: "google",
      token: INVITATION_TOKEN,
      returnPath: "/dhcw/",
      beforeLeave,
    })

    expect(outcome).toBe("redirecting")
    expect(harness.scripted.calls.at(-1)).toEqual({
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
    expect(harness.navigate).toHaveBeenCalledWith(SAFE_ADDRESS)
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
      harness.scripted.on("GET", "/me", refusal(401))
      harness.scripted.on("POST", "/auth/sign-in", answer)
      harness.start()
      await settle()
      const beforeLeave = vi.fn()

      const outcome = await harness.client?.redeemInvitation({
        provider: "google",
        token: INVITATION_TOKEN,
        returnPath: "/dhcw/",
        beforeLeave,
      })

      expect(outcome).toBe("unavailable")
      expect(beforeLeave).not.toHaveBeenCalled()
      expect(harness.navigate).not.toHaveBeenCalled()
      expect(harness.state()).toEqual({ status: "ready" })
    },
  )

  it("neither lets held work go nor leaves once its caller lets the attempt go while the API answers (D15)", async () => {
    const connectedClient = await harness.startConnected()
    const attempt = new AbortController()
    harness.scripted.on("POST", "/auth/sign-in", () => {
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
    expect(harness.scripted.calls.at(-1)?.options).toMatchObject({
      signal: attempt.signal,
    })
    expect(beforeLeave).not.toHaveBeenCalled()
    expect(harness.navigate).not.toHaveBeenCalled()
  })

  it("answers unavailable for a token the API could never hold, without sending it (D11)", async () => {
    harness.scripted.on("GET", "/me", refusal(401))
    harness.start()
    await settle()
    const sent = harness.scripted.calls.length

    const outcome = await harness.client?.redeemInvitation({
      provider: "google",
      token: "",
      returnPath: "/dhcw/",
    })

    expect(outcome).toBe("unavailable")
    expect(harness.scripted.calls).toHaveLength(sent)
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
      const connectedClient = await harness.startConnected()
      const before = connectedClient.getSnapshot()
      harness.scripted.on("POST", "/auth/sign-in", answer)
      const beforeLeave = vi.fn()

      const redeeming = connectedClient.redeemInvitation({
        provider: "google",
        token: INVITATION_TOKEN,
        returnPath: "/dhcw/",
        beforeLeave,
      })

      await expect(redeeming).rejects.toBeInstanceOf(AppError)
      expect(beforeLeave).not.toHaveBeenCalled()
      expect(harness.navigate).not.toHaveBeenCalled()
      expect(connectedClient.getSnapshot()).toBe(before)
    },
  )
})
