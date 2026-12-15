import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import AuthTestHost from "../testing/auth-test-host.svelte"
import { createFakeAuthClient } from "../testing/fake-auth-client"
import ReconnectButton from "./reconnect-button.svelte"

describe("ReconnectButton", () => {
  it("calls authClient.connect() synchronously inside the click handler before onReconnect in Sheets mode", async () => {
    const user = userEvent.setup()
    const order: string[] = []
    const client = createFakeAuthClient({ status: "expired" })
    client.connect.mockImplementation(() => {
      order.push("connect")
    })
    const onReconnect = vi.fn(() => {
      order.push("onReconnect")
    })
    render(AuthTestHost, {
      client,
      component: ReconnectButton,
      componentProps: { size: "sm", onReconnect },
    })

    await user.click(screen.getByRole("button", { name: "Reconnect" }))
    expect(order).toEqual(["connect", "onReconnect"])

    client.setState({ status: "connecting" })
    flushSync()
    const busy = screen.getByRole("button", { name: "Reconnect" })
    expect(busy).toHaveAttribute("aria-busy", "true")
    expect(busy).toHaveAttribute("aria-disabled", "true")
  })

  it("renders SignInAgainLink in API mode and notifies onReconnect on click", async () => {
    const user = userEvent.setup()
    const client = createFakeAuthClient({ status: "expired" }, { mode: "api" })
    const onReconnect = vi.fn()
    render(AuthTestHost, {
      client,
      component: ReconnectButton,
      componentProps: { size: "sm", onReconnect },
    })

    const link = screen.getByRole("link", {
      name: "Sign in again (opens in a new tab)",
    })
    link.addEventListener("click", (event) => {
      event.preventDefault()
    })
    await user.click(link)
    expect(onReconnect).toHaveBeenCalledOnce()
  })
})
