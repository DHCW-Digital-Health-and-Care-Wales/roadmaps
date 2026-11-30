import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { renderWithProviders } from "@/test/render-with-providers"

import { openAccountMenu } from "../testing/account-menu"

afterEach(() => {
  window.location.hash = ""
})

const SIGNED_IN = /^Account, Alex Lead$/

async function renderMenu(authState: AuthState, path = "/dhcw") {
  const rendered = await renderWithProviders({
    authMode: "api",
    authState,
    path,
  })
  return { ...rendered, user: userEvent.setup() }
}

describe("API mode's account menu while signed out (STY-109 D19)", () => {
  it("holds the theme alone, under a trigger that is just Account", async () => {
    const { user } = await renderMenu({ status: "ready" }, "/sign-in")

    const menu = await openAccountMenu(user)

    expect(menu.getAllByRole("menuitem")).toHaveLength(1)
    expect(
      menu.getByRole("menuitem", { name: "Switch to dark theme" }),
    ).toBeInTheDocument()
  })
})

describe("API mode's account menu while signed in (STY-109 D19)", () => {
  it("names the person on its trigger, and in the menu their role and organisation", async () => {
    const { user } = await renderMenu(apiConnected())

    const menu = await openAccountMenu(user, SIGNED_IN)

    expect(menu.getByText("Alex Lead")).toBeInTheDocument()
    expect(menu.getByText("Product Lead")).toBeInTheDocument()
    expect(menu.getByText("Digital Health and Care Wales")).toBeInTheDocument()
    expect(
      menu.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "Account",
      expect.stringContaining("theme"),
      "Edit in a dialog",
      "Sign out",
    ])
  })

  it("shows the organisation in Welsh where it has a Welsh name", async () => {
    const { user } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(),
      path: "/dhcw",
      language: "cy",
    }).then((rendered) => ({ ...rendered, user: userEvent.setup() }))

    const menu = await openAccountMenu(user, /^Cyfrif, Alex Lead$/)

    expect(menu.getByText("Iechyd a Gofal Digidol Cymru")).toBeInTheDocument()
  })

  it("leads to the Account page", async () => {
    const { user, router } = await renderMenu(apiConnected())
    const menu = await openAccountMenu(user, SIGNED_IN)

    await user.click(menu.getByRole("menuitem", { name: "Account" }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/account")
    })
  })

  it("signs out with nothing pending, once the menu has closed", async () => {
    const { user, authClient } = await renderMenu(apiConnected())
    const menu = await openAccountMenu(user, SIGNED_IN)

    await user.click(menu.getByRole("menuitem", { name: "Sign out" }))

    await waitFor(() => {
      expect(authClient.disconnect).toHaveBeenCalledOnce()
    })
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
  })

  it("offers no Sign in again while the session is live", async () => {
    const { user } = await renderMenu(apiConnected())
    const menu = await openAccountMenu(user, SIGNED_IN)

    expect(
      menu.queryByRole("menuitem", { name: /Sign in again/ }),
    ).not.toBeInTheDocument()
  })
})

describe("API mode's account menu once the session has expired (STY-109 D11, D19)", () => {
  const expired: AuthState = {
    status: "expired",
    session: createTestApiSession(),
  }

  it("keeps naming the person, and offers Sign in again (its link's own test holds where it goes)", async () => {
    const { user } = await renderMenu(expired)

    const menu = await openAccountMenu(user, SIGNED_IN)

    expect(menu.getByText("Alex Lead")).toBeInTheDocument()
    expect(
      menu.getByRole("menuitem", {
        name: "Sign in again (opens in a new tab)",
      }).tagName,
    ).toBe("A")
    expect(menu.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument()
  })
})
