import type { MeResponse } from "@roadmaps/api-types"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { apiSessionOf, type AuthState } from "@/domain/auth/auth-client"

import type { ApiAuthClientHandle } from "./api-auth-client"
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
} from "./testing/api-auth-harness"

const OTHER_PERSON_ID = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"

const harness = createApiAuthHarness()

beforeEach(() => {
  harness.reset()
})

afterEach(() => {
  harness.dispose()
})

describe("createApiAuthClient: extending (D10)", () => {
  it("connect() extends a connected session, asserting the person", async () => {
    await harness.startConnected()
    harness.scripted.on("POST", "/auth/extend", () => ({
      idleExpiresAt: iso(NOW + 70 * MINUTE),
      absoluteExpiresAt: iso(ABSOLUTE_EXPIRES_AT),
    }))

    harness.client?.connect()
    await settle()

    expect(harness.scripted.calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/auth/extend",
      options: { access: "signed-in" },
    })
    expect(harness.state()).toMatchObject({
      status: "connected",
      expiresAt: NOW + 70 * MINUTE,
      session: { idleExpiresAt: NOW + 70 * MINUTE },
    })
    expect(harness.state()).not.toHaveProperty("lastError")
  })

  it("keeps the session with session-check-failed when the API can't be reached", async () => {
    await harness.startConnected()
    harness.scripted.on("POST", "/auth/extend", networkFailure)

    await harness.client?.extendSession()

    expect(harness.state()).toMatchObject({
      status: "connected",
      expiresAt: IDLE_EXPIRES_AT,
      lastError: "session-check-failed",
    })
  })

  it("expires the session when the API says it has ended (401)", async () => {
    await harness.startConnected()
    harness.scripted.on("POST", "/auth/extend", refusal(401))

    await harness.client?.extendSession()

    expect(harness.state()).toEqual(expired())
    expect(harness.client?.personId()).toBe(PERSON_ID)
  })

  it("slides the idle expiry on activity, at most once a minute, never past the absolute expiry (D10)", async () => {
    await harness.startConnected()

    vi.setSystemTime(NOW + 30 * MINUTE)
    harness.client?.noteActivity()
    expect(harness.state()).toMatchObject({ expiresAt: NOW + 90 * MINUTE })

    vi.setSystemTime(NOW + 30 * MINUTE + 59_000)
    harness.client?.noteActivity()
    expect(harness.state()).toMatchObject({ expiresAt: NOW + 90 * MINUTE })

    vi.setSystemTime(ABSOLUTE_EXPIRES_AT - 10 * MINUTE)
    harness.client?.noteActivity()
    expect(harness.state()).toMatchObject({
      expiresAt: ABSOLUTE_EXPIRES_AT,
      session: { idleExpiresAt: ABSOLUTE_EXPIRES_AT },
    })
  })

  it("takes an extension the API granted, though the local timer expired the session meanwhile (D14)", async () => {
    await harness.startConnected()
    const extend = deferred()
    harness.scripted.on("POST", "/auth/extend", extend.answer)

    const extending = harness.client?.extendSession()
    await settle()
    await vi.advanceTimersByTimeAsync(IDLE_EXPIRES_AT - NOW)
    expect(harness.state().status).toBe("expired")
    extend.settle(() => ({
      idleExpiresAt: iso(IDLE_EXPIRES_AT + 60 * MINUTE),
      absoluteExpiresAt: iso(ABSOLUTE_EXPIRES_AT),
    }))
    await extending

    expect(harness.state()).toMatchObject({
      status: "connected",
      expiresAt: IDLE_EXPIRES_AT + 60 * MINUTE,
      session: { personId: PERSON_ID },
    })
  })

  it("counts none of its own session calls as activity: each sets the expiry itself, or ends the session", async () => {
    await harness.startConnected()
    harness.scripted.on("POST", "/auth/extend", () => ({
      idleExpiresAt: iso(IDLE_EXPIRES_AT),
      absoluteExpiresAt: iso(ABSOLUTE_EXPIRES_AT),
    }))
    harness.scripted.on("POST", "/auth/sign-out", () => ({ status: "ok" }))

    await harness.client?.extendSession()
    await harness.client?.signOut()

    expect(
      harness.scripted.calls.filter((call) => call.options.activity !== false),
    ).toEqual([])
  })

  it("drops a failure a slide outlives, and publishes nothing once capped at the absolute expiry", async () => {
    await harness.startConnected()
    harness.scripted.on("POST", "/auth/sign-out", networkFailure)
    await harness.client?.signOut()
    expect(harness.state()).toMatchObject({ lastError: "sign-out-failed" })

    vi.setSystemTime(ABSOLUTE_EXPIRES_AT - 30 * MINUTE)
    harness.client?.noteActivity()
    expect(harness.state()).toMatchObject({ expiresAt: ABSOLUTE_EXPIRES_AT })
    expect(harness.state()).not.toHaveProperty("lastError")

    const capped = harness.state()
    vi.setSystemTime(ABSOLUTE_EXPIRES_AT - 20 * MINUTE)
    harness.client?.noteActivity()
    expect(harness.state()).toBe(capped)
  })

  it.each<[string, () => Promise<void> | undefined]>([
    [
      "a session check",
      () => {
        harness.scripted.on("GET", "/me", refusal(401))
        return harness.client?.refreshSession()
      },
    ],
    [
      "the data source",
      () => {
        harness.client?.reportUnauthenticated()
        return undefined
      },
    ],
  ])(
    "lets no later extension undo a 401 from %s, which proves the session ended (D14)",
    async (_name, refuse) => {
      await harness.startConnected()
      const extend = deferred()
      harness.scripted.on("POST", "/auth/extend", extend.answer)

      const extending = harness.client?.extendSession()
      await settle()
      await refuse()
      expect(harness.state().status).toBe("expired")
      extend.settle(() => ({
        idleExpiresAt: iso(IDLE_EXPIRES_AT + 60 * MINUTE),
        absoluteExpiresAt: iso(ABSOLUTE_EXPIRES_AT),
      }))
      await extending

      expect(harness.state()).toEqual(expired())
    },
  )
})

describe("createApiAuthClient: expiry (D10, D14)", () => {
  it("expires at expiresAt, keeping the person it confirmed (D13)", async () => {
    await harness.startConnected()

    await vi.advanceTimersByTimeAsync(IDLE_EXPIRES_AT - NOW - 1)
    expect(harness.state().status).toBe("connected")
    await vi.advanceTimersByTimeAsync(1)

    expect(harness.state()).toEqual(expired())
    expect(harness.client?.personId()).toBe(PERSON_ID)
  })

  it("checks the clock at once when the tab becomes visible, before the API answers", async () => {
    await harness.startConnected()
    harness.scripted.on("GET", "/me", deferred().answer)

    vi.setSystemTime(IDLE_EXPIRES_AT)
    document.dispatchEvent(new Event("visibilitychange"))

    expect(harness.state()).toEqual(expired())
  })

  it("expires a connected session the data source refused", async () => {
    await harness.startConnected()

    harness.client?.reportUnauthenticated()

    expect(harness.state()).toEqual(expired())
  })

  it.each([
    ["a network failure", networkFailure],
    ["a 5xx", refusal(503)],
  ])(
    "keeps an expired session expired, with session-check-failed, after %s",
    async (_name, answer) => {
      await harness.startConnected()
      harness.client?.reportUnauthenticated()
      harness.scripted.on("GET", "/me", answer)

      await harness.client?.refreshSession()

      expect(harness.state()).toEqual(expired("session-check-failed"))
    },
  )

  it("keeps an expired session expired when a check finds nobody (401)", async () => {
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("GET", "/me", refusal(401))

    await harness.client?.refreshSession()

    expect(harness.state()).toEqual(expired())
  })

  it("drops a failure an expired session carried when a check reaches the API and finds nobody (401)", async () => {
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("GET", "/me", networkFailure, refusal(401))
    await harness.client?.refreshSession()
    expect(harness.state()).toMatchObject({ lastError: "session-check-failed" })

    await harness.client?.refreshSession()

    expect(harness.state()).toEqual(expired())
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
      const connected = await harness.startConnected()
      harness.scripted.on("POST", path, () => ({ status: "ok" }))

      act(connected)
      await settle()

      expect(harness.scripted.calls.at(-1)).toMatchObject({
        method: "POST",
        path,
        options: { access: "signed-in" },
      })
      expect(harness.state()).toEqual({ status: "ready" })
      expect(harness.client?.personId()).toBeNull()
      expect(harness.onSignOut).toHaveBeenCalledOnce()
    },
  )

  it("treats a 401 as signed out, from an expired session too", async () => {
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("POST", "/auth/sign-out", refusal(401))

    await harness.client?.signOut()

    expect(harness.state()).toEqual({ status: "ready" })
    expect(harness.onSignOut).toHaveBeenCalledOnce()
  })

  it("signs this tab out on a 401 to sign out everywhere, never saying the others ended (STY-109 S3)", async () => {
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("POST", "/auth/sign-out-all", refusal(401))

    await harness.client?.signOutAll()

    expect(harness.state()).toEqual({
      status: "ready",
      lastError: "sign-out-all-incomplete",
    })
    expect(harness.client?.personId()).toBeNull()
    expect(harness.onSignOut).toHaveBeenCalledOnce()
  })

  it.each([
    ["a network failure", networkFailure],
    ["a 5xx", refusal(500)],
  ])(
    "keeps a connected session with sign-out-failed after %s (D9)",
    async (_name, answer) => {
      await harness.startConnected()
      harness.scripted.on("POST", "/auth/sign-out", answer)

      await harness.client?.signOut()

      expect(harness.state()).toMatchObject({
        status: "connected",
        lastError: "sign-out-failed",
      })
      expect(harness.client?.personId()).toBe(PERSON_ID)
      expect(harness.onSignOut).not.toHaveBeenCalled()
    },
  )

  it("keeps an expired session expired, with sign-out-failed, when the API can't be reached", async () => {
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("POST", "/auth/sign-out", networkFailure)

    await harness.client?.signOut()

    expect(harness.state()).toEqual(expired("sign-out-failed"))
  })

  it("ignores a session check that answers after a sign-out", async () => {
    await harness.startConnected()
    let answerCheck: (value: MeResponse) => void = () => undefined
    harness.scripted.on(
      "GET",
      "/me",
      () =>
        new Promise<MeResponse>((resolve) => {
          answerCheck = resolve
        }),
    )
    harness.scripted.on("POST", "/auth/sign-out", () => ({ status: "ok" }))

    const check = harness.client?.refreshSession()
    await settle()
    await harness.client?.signOut()
    answerCheck(me())
    await check

    expect(harness.state()).toEqual({ status: "ready" })
  })
})

describe("createApiAuthClient: checking again as the tab comes back (STY-109 D9)", () => {
  const COOLDOWN_MS = 3_000

  function meChecks(): number {
    return harness.scripted.calls.filter((call) => call.path === "/me").length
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
        await harness.startConnected()
      },
    ],
    [
      "expired",
      async () => {
        await harness.startConnected()
        harness.client?.reportUnauthenticated()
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
    harness.scripted.on("GET", "/me", refusal(401))
    harness.start()
    await settle()
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS)

    for (const [, comeBack] of comebacks) comeBack()
    await settle()

    expect(meChecks()).toBe(1)
  })

  it("asks once while a check is under way, and again only after a short cooldown", async () => {
    await harness.startConnected()
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS)
    const check = deferred()
    harness.scripted.on("GET", "/me", check.answer)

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
    await harness.startConnected()
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS)
    const checks = meChecks()
    harness.client?.dispose()

    for (const [, comeBack] of comebacks) comeBack()
    await settle()

    expect(meChecks()).toBe(checks)
  })
})

describe("createApiAuthClient: another person (D8, D13)", () => {
  it("signs the tab out once, however often a mismatch is reported (STY-109 D9)", async () => {
    await harness.startConnected()
    harness.client?.notePersonMismatch()
    const signedOut = harness.state()

    harness.client?.notePersonMismatch()
    harness.scripted.on("GET", "/me", () => me({ personId: OTHER_PERSON_ID }))
    await harness.client?.refreshSession()

    expect(harness.state()).toBe(signedOut)
    expect(harness.onSignOut).toHaveBeenCalledOnce()
  })

  it("treats the tab as signed out when a call asserts the wrong person", async () => {
    await harness.startConnected()
    harness.scripted.on(
      "POST",
      "/auth/extend",
      refusal(409, "auth.person_mismatch"),
    )

    await harness.client?.extendSession()

    expect(harness.state()).toEqual({
      status: "ready",
      lastError: "person-mismatch",
    })
    expect(harness.onSignOut).toHaveBeenCalledOnce()
    // Kept, so the tab keeps refusing the other person's session.
    expect(harness.client?.personId()).toBe(PERSON_ID)
  })

  it("never publishes another person's session from a check, however often it checks", async () => {
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("GET", "/me", () => me({ personId: OTHER_PERSON_ID }))
    const states: AuthState[] = []
    harness.client?.subscribe(() => states.push(harness.state()))

    await harness.client?.refreshSession()
    await harness.client?.refreshSession()

    expect(states.some((each) => each.status === "connected")).toBe(false)
    expect(harness.state()).toEqual({
      status: "ready",
      lastError: "person-mismatch",
    })
    expect(harness.client?.personId()).toBe(PERSON_ID)
    expect(harness.onSignOut).toHaveBeenCalledOnce()
  })

  it("carries on when a check finds the same person again, signed in again in another tab", async () => {
    await harness.startConnected()
    harness.client?.reportUnauthenticated()
    harness.scripted.on("GET", "/me", () => me())

    await harness.client?.refreshSession()

    expect(harness.state().status).toBe("connected")
    expect(apiSessionOf(harness.state())?.personId).toBe(PERSON_ID)
    expect(harness.onSignOut).not.toHaveBeenCalled()
  })

  it("keeps the session with session-check-failed when a check of a connected session fails", async () => {
    await harness.startConnected()
    harness.scripted.on("GET", "/me", networkFailure)

    await harness.client?.refreshSession()

    expect(harness.state()).toMatchObject({
      status: "connected",
      lastError: "session-check-failed",
    })
  })

  it("keeps a tab another person signed out signed out, when a later check finds nobody (401)", async () => {
    await harness.startConnected()
    harness.client?.notePersonMismatch()
    harness.scripted.on("GET", "/me", refusal(401))

    await harness.client?.refreshSession()

    expect(harness.state()).toEqual({
      status: "ready",
      lastError: "person-mismatch",
    })
  })
})
