import { render } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { AppError } from "@/lib/errors"
import { testState } from "@/test/test-effect-root.svelte.ts"
import { connected } from "@/test/connected-state"

import AuthTestHost from "./testing/auth-test-host.svelte"
import { createFakeAuthClient } from "./testing/fake-auth-client"
import {
  refusedRead,
  useSessionCheck,
  type SessionCheckInput,
} from "./use-session-check.svelte.ts"

function setup(initial: SessionCheckInput) {
  const input = testState(initial)
  const authClient = createFakeAuthClient(apiConnected(), { mode: "api" })
  render(AuthTestHost, {
    client: authClient,
    run: () => {
      useSessionCheck(() => input.value)
    },
  })
  if (authClient.mode !== "api") throw new Error("Expected API mode")
  return {
    authClient,
    update: (next: Partial<SessionCheckInput>) => {
      input.value = { ...input.value, ...next }
      flushSync()
    },
  }
}

describe("refusedRead", () => {
  it("flags forbidden and not-found AppErrors only", () => {
    expect(refusedRead(new AppError("forbidden"))).toBe(true)
    expect(refusedRead(new AppError("not-found"))).toBe(true)
    expect(refusedRead(new AppError("network"))).toBe(false)
    expect(refusedRead(new Error("plain"))).toBe(false)
    expect(refusedRead(null)).toBe(false)
  })
})

describe("useSessionCheck", () => {
  it("checks the session while due, again on each answer or failed read, and not otherwise (STY-113 D15)", () => {
    const { authClient, update } = setup({
      due: false,
      answeredAt: 1,
      failedAt: 0,
    })
    expect(authClient.refreshSession).not.toHaveBeenCalled()

    update({ due: true })
    expect(authClient.refreshSession).toHaveBeenCalledTimes(1)
    // An answer equal to the last, then a failed read: each checks again.
    update({ answeredAt: 2 })
    update({ failedAt: 3 })
    expect(authClient.refreshSession).toHaveBeenCalledTimes(3)

    update({ due: false, answeredAt: 4 })
    expect(authClient.refreshSession).toHaveBeenCalledTimes(3)
  })

  it("renders without an API session in Sheets mode", () => {
    const authClient = createFakeAuthClient(connected)
    render(AuthTestHost, {
      client: authClient,
      run: () => {
        useSessionCheck(() => ({ due: true, answeredAt: 1, failedAt: 0 }))
      },
    })
    expect(authClient.mode).toBe("sheets")
  })
})
