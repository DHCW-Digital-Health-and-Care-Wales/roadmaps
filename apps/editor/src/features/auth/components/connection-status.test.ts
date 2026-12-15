import { render, screen } from "@testing-library/svelte"
import { describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"

import AuthTestHost from "../testing/auth-test-host.svelte"
import { createFakeAuthClient } from "../testing/fake-auth-client"
import ConnectionStatus from "./connection-status.svelte"

const expiresAt = Date.now() + 3_600_000

describe("ConnectionStatus", () => {
  it.each([
    [{ status: "initializing" }, "Getting ready…"],
    [{ status: "ready" }, "Not connected"],
    [{ status: "connecting" }, "Connecting…"],
    [{ status: "connected", expiresAt }, "Google connected"],
    [{ status: "expired" }, "Session expired"],
    [{ status: "error", error: "access-denied" }, "Connection failed"],
  ] as const satisfies readonly (readonly [AuthState, string])[])(
    "announces %j as %s, to assistive technology only (STY-056 S1)",
    (state, text) => {
      render(AuthTestHost, {
        client: createFakeAuthClient(state),
        component: ConnectionStatus,
      })

      const status = screen.getByRole("status")
      expect(status).toHaveTextContent(text)
      expect(status).toHaveClass("sr-only")
    },
  )

  it("announces in Welsh", () => {
    render(AuthTestHost, {
      client: createFakeAuthClient({ status: "ready" }),
      language: "cy",
      component: ConnectionStatus,
    })

    expect(screen.getByRole("status")).toHaveTextContent("Heb gysylltu")
  })
})
