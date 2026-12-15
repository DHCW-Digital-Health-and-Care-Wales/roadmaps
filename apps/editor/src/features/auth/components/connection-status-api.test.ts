import { render, screen } from "@testing-library/svelte"
import { describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"

import AuthTestHost from "../testing/auth-test-host.svelte"
import { createFakeAuthClient } from "../testing/fake-auth-client"
import ConnectionStatus from "./connection-status.svelte"

function renderStatus(state: AuthState, language?: "cy") {
  render(AuthTestHost, {
    client: createFakeAuthClient(state, { mode: "api" }),
    language,
    component: ConnectionStatus,
  })
  return screen.getByRole("status")
}

describe("ConnectionStatus in API mode (STY-109 D12)", () => {
  it.each([
    [{ status: "initializing" }, "Getting ready…"],
    [{ status: "ready" }, "Signed out"],
    [{ status: "connecting" }, "Signing in…"],
    [apiConnected(), "Signed in"],
    [{ status: "expired", session: createTestApiSession() }, "Session expired"],
    [{ status: "error", error: "session-check-failed" }, "Not signed in"],
  ] as const satisfies readonly (readonly [AuthState, string])[])(
    "announces %j as %s, to assistive technology only, with no Google in it",
    (state, text) => {
      const status = renderStatus(state)

      expect(status).toHaveTextContent(text)
      expect(status).not.toHaveTextContent(/Google/i)
      expect(status).toHaveClass("sr-only")
    },
  )

  it("announces in Welsh", () => {
    expect(renderStatus({ status: "ready" }, "cy")).toHaveTextContent(
      "Wedi allgofnodi",
    )
  })
})
