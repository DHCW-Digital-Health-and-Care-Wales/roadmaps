import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import AuthTestHost from "../testing/auth-test-host.svelte"
import { createFakeAuthClient } from "../testing/fake-auth-client"
import ConnectButton from "./connect-button.svelte"

describe("ConnectButton", () => {
  it("calls authClient.connect() synchronously on click in Sheets mode and reflects expired/busy states", async () => {
    const user = userEvent.setup()
    const client = createFakeAuthClient({ status: "ready" })
    render(AuthTestHost, {
      client,
      component: ConnectButton,
    })

    const button = screen.getByRole("button", { name: "Connect Google" })
    await user.click(button)
    expect(client.connect).toHaveBeenCalledOnce()

    client.setState({ status: "expired" })
    flushSync()
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeVisible()

    client.setState({ status: "connecting" })
    flushSync()
    const busy = screen.getByRole("button", { name: "Connect Google" })
    expect(busy).toHaveAttribute("aria-busy", "true")
    expect(busy).toHaveAttribute("aria-disabled", "true")
  })

  it("renders SignInAgainLink in API mode", () => {
    const client = createFakeAuthClient({ status: "expired" }, { mode: "api" })
    render(AuthTestHost, {
      client,
      component: ConnectButton,
    })

    expect(
      screen.getByRole("link", { name: "Sign in again (opens in a new tab)" }),
    ).toHaveAttribute("href", "#/sign-in?returnTo=%2Fauth%2Fsigned-in")
  })
})
