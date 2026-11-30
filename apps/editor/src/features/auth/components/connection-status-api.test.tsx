import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { renderWithI18n } from "@/test/render-with-i18n"

import { AuthProvider } from "../auth-provider"
import { createFakeAuthClient } from "../testing/fake-auth-client"
import { ConnectionStatus } from "./connection-status"

function renderStatus(state: AuthState, language?: "cy") {
  renderWithI18n(
    <AuthProvider client={createFakeAuthClient(state, { mode: "api" })}>
      <ConnectionStatus />
    </AuthProvider>,
    { language },
  )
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
