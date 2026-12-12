import { expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { connected } from "@/test/connected-state"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { useSessionCheck } from "./use-session-check"

function setup(initial: {
  due: boolean
  answeredAt: number
  failedAt: number
}) {
  let props = initial
  const rendered = renderHookWithProviders(
    () => {
      useSessionCheck(props.due, props.answeredAt, props.failedAt)
    },
    { authMode: "api", authState: apiConnected() },
  )
  const { authClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected API mode")
  return {
    authClient,
    update: (next: Partial<typeof initial>) => {
      props = { ...props, ...next }
      rendered.rerender()
    },
  }
}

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
  const rendered = renderHookWithProviders(
    () => {
      useSessionCheck(true, 1, 0)
    },
    { authState: connected },
  )
  expect(rendered.authClient.mode).toBe("sheets")
})
