import { describe, expect, it } from "vitest"

import { apiSessionOf } from "@/domain/auth/auth-client"

import { createFakeAuthClient } from "./fake-auth-client"

describe("createFakeAuthClient", () => {
  it("expires a connected session when unauthenticated is reported", () => {
    const client = createFakeAuthClient()
    client.connect()
    client.reportUnauthenticated()
    expect(client.getSnapshot()).toEqual({ status: "expired" })
  })

  it.each([
    ["sheets", false],
    ["api", true],
  ] as const)(
    "stands in for the %s client, connecting with a session only in API mode",
    (mode, hasSession) => {
      const client = createFakeAuthClient(undefined, { mode })

      client.connect()

      expect(client.mode).toBe(mode)
      expect(apiSessionOf(client.getSnapshot()) !== null).toBe(hasSession)
    },
  )
})
