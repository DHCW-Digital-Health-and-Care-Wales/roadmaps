import { screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import RoadmapsPage from "@/features/roadmaps/pages/roadmaps-page.svelte"
import type { Language } from "@/i18n"
import { renderWithProviders } from "@/test/render-with-providers"

import { findReconnectDialog } from "../testing/reconnect-dialog"

const session = createTestApiSession()
const expired: AuthState = { status: "expired", session }
const roadmaps = [createTestRoadmap("producta", "Product A roadmap")]

/** The workspace with an expired session, where Refresh needs one (STY-057). */
function renderExpired(
  authState: AuthState = expired,
  { language = "en" }: { language?: Language } = {},
) {
  const rendered = renderWithProviders(RoadmapsPage, {
    authMode: "api",
    authState,
    url: "/dhcw/",
    routeId: "/[tenantSlug]",
    params: { tenantSlug: "dhcw" },
    roadmaps,
    language,
  })
  const { authClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected an API client")
  const user = userEvent.setup()
  return {
    ...rendered,
    user,
    refreshSession: vi.mocked(authClient.refreshSession),
    ask: async () => {
      await user.click(await screen.findByRole("button", { name: "Refresh" }))
      return findReconnectDialog()
    },
  }
}

/** Follows the dialog's link, as a person would in a new tab. */
async function followSignInAgain(
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
  name = /Sign in again/,
) {
  const link = within(dialog).getByRole("link", { name })
  link.addEventListener("click", (event) => {
    event.preventDefault()
  })
  await user.click(link)
}

describe("the dialog that asks an API tab to sign in again (STY-109 D11, D18)", () => {
  it("asks to sign in again in a new tab, offering no Reconnect", async () => {
    const { ask } = renderExpired()

    const dialog = await ask()

    expect(dialog).toHaveAccessibleDescription(
      "Sign in again in a new tab, then come back here to carry on. Your changes are kept in this tab.",
    )
    expect(
      within(dialog).getByRole("link", {
        name: "Sign in again (opens in a new tab)",
      }),
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole("button", { name: "Reconnect" }),
    ).not.toBeInTheDocument()
    expect(
      within(dialog).queryByRole("button", { name: "I've signed in" }),
    ).not.toBeInTheDocument()
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument()
  })

  it("says to come back once the link is followed, and offers I've signed in", async () => {
    const { user, ask } = renderExpired()
    const dialog = await ask()

    await followSignInAgain(user, dialog)

    expect(
      within(dialog).getByText(
        "Come back here once you've signed in on the new tab.",
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("button", { name: "I've signed in" }),
    ).toBeInTheDocument()
  })

  it("asks the API at once on I've signed in, and says nobody is signed in yet when the session is still expired", async () => {
    const { user, ask, refreshSession } = renderExpired()
    const dialog = await ask()
    await followSignInAgain(user, dialog)

    await user.click(
      within(dialog).getByRole("button", { name: "I've signed in" }),
    )

    expect(refreshSession).toHaveBeenCalledOnce()
    expect(await within(dialog).findByRole("status")).toHaveTextContent(
      "You're not signed in yet.",
    )
    expect(
      within(dialog).queryByText("Couldn't check your sign-in"),
    ).not.toBeInTheDocument()
    expect(dialog).toBeInTheDocument()
  })

  it("warns that it couldn't check the sign-in when the session check failed", async () => {
    const { user, ask, authClient, refreshSession } = renderExpired()
    const dialog = await ask()
    await followSignInAgain(user, dialog)
    refreshSession.mockImplementationOnce(() => {
      authClient.setState({ ...expired, lastError: "session-check-failed" })
      return Promise.resolve()
    })

    await user.click(
      within(dialog).getByRole("button", { name: "I've signed in" }),
    )

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't check your sign-in",
    )
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument()
  })

  it("closes once the check finds the person signed in", async () => {
    const { user, ask, authClient, refreshSession } = renderExpired()
    const dialog = await ask()
    await followSignInAgain(user, dialog)
    refreshSession.mockImplementationOnce(() => {
      authClient.setState(apiConnected())
      return Promise.resolve()
    })

    await user.click(
      within(dialog).getByRole("button", { name: "I've signed in" }),
    )

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
  })

  it("closes when the tab signs out, dropping what waited on the session (D10)", async () => {
    const { ask, authClient } = renderExpired()
    await ask()

    authClient.setState({ status: "ready" })
    flushSync()

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
  })

  it("is Welsh throughout", async () => {
    const { user, authClient } = renderExpired(expired, {
      language: "cy",
    })
    await user.click(await screen.findByRole("button", { name: "Adnewyddu" }))

    const dialog = await findReconnectDialog("Mae eich sesiwn wedi dod i ben")
    await followSignInAgain(user, dialog, /Mewngofnodi eto/)

    expect(dialog).toHaveAccessibleDescription(
      "Mewngofnodwch eto mewn tab newydd, yna dewch yn ôl yma i barhau. Mae eich newidiadau wedi'u cadw yn y tab hwn.",
    )
    expect(
      within(dialog).getByText(
        "Dewch yn ôl yma ar ôl mewngofnodi yn y tab newydd.",
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("button", { name: "Rydw i wedi mewngofnodi" }),
    ).toBeInTheDocument()
    expect(authClient.getSnapshot().status).toBe("expired")
  })
})
