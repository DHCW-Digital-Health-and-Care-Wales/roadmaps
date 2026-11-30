import { act } from "react"
import { describe, expect, it } from "vitest"

import { settledAuthState } from "./route-context"
import { createFakeAuthClient } from "./testing/fake-auth-client"

describe("settledAuthState (STY-109 D16)", () => {
  it("is the state at once once the startup check has answered", async () => {
    const auth = createFakeAuthClient({ status: "ready" })

    await expect(settledAuthState(auth)).resolves.toEqual({ status: "ready" })
  })

  it("waits out initializing, then is the state the check answered with", async () => {
    const auth = createFakeAuthClient({ status: "initializing" })
    const settled = settledAuthState(auth)
    let answered = false
    void settled.then(() => {
      answered = true
    })

    await Promise.resolve()
    expect(answered).toBe(false)
    act(() => {
      auth.setState({ status: "error", error: "session-check-failed" })
    })

    await expect(settled).resolves.toEqual({
      status: "error",
      error: "session-check-failed",
    })
  })
})
