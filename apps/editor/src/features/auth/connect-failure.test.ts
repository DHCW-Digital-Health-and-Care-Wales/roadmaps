import { describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"

import { connectFailure } from "./connect-failure"

describe("connectFailure", () => {
  it.each<[AuthState, ReturnType<typeof connectFailure>]>([
    [
      { status: "error", error: "sign-in-failed" },
      { kind: "failed", code: "sign-in-failed" },
    ],
    [
      { status: "ready", lastError: "popup-closed" },
      { kind: "cancelled", code: "popup-closed" },
    ],
    [
      { status: "expired", lastError: "popup-blocked" },
      { kind: "cancelled", code: "popup-blocked" },
    ],
    // API mode's session outcomes are no attempt to connect (STY-107 D8, D9).
    [{ status: "ready", lastError: "person-mismatch" }, null],
    [{ status: "expired", lastError: "sign-out-failed" }, null],
    [{ status: "connected", expiresAt: 1, lastError: "unknown" }, null],
  ])("reads %j as %j", (state, failure) => {
    expect(connectFailure(state)).toEqual(failure)
  })
})
