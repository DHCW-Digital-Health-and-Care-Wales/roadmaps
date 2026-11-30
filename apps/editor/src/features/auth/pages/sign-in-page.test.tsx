import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import { apiConnected } from "@/domain/auth/testing/test-api-session"
import type { Language } from "@/i18n"
import { renderWithProviders } from "@/test/render-with-providers"

const signedOut: AuthState = { status: "ready" }

async function renderSignIn(
  search = "",
  {
    authState = signedOut,
    language = "en",
  }: { authState?: AuthState; language?: Language } = {},
) {
  const rendered = await renderWithProviders({
    authMode: "api",
    authState,
    path: `/sign-in${search}`,
    language,
  })
  const { authClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected an API client")
  return {
    ...rendered,
    signIn: authClient.signIn,
    user: userEvent.setup(),
    location: () => rendered.router.state.location,
  }
}

function main() {
  return within(screen.getByRole("main"))
}

describe("the sign-in card (STY-109 D11)", () => {
  it("offers the provider's button and says access is by invitation", async () => {
    await renderSignIn()

    expect(
      main().getByRole("heading", {
        level: 1,
        name: "Sign in to Roadmap Editor",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Sign in with Google" }),
    ).toBeEnabled()
    expect(
      main().getByText(
        "Access is by invitation from an admin at your organisation.",
      ),
    ).toBeInTheDocument()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    expect(main().queryByRole("note")).not.toBeInTheDocument()
  })

  it.each([
    [
      "a validated return path",
      "?returnTo=%2Fdhcw%2Ffamilies%3Ftoken%3Dx",
      "/dhcw/families",
    ],
    [
      "a return path that is refused",
      "?returnTo=https%3A%2F%2Fevil.example%2F",
      "/",
    ],
    ["no return path", "", undefined],
  ])("signs in with %s (D14)", async (_name, search, returnPath) => {
    const { user, signIn } = await renderSignIn(search)

    await user.click(
      main().getByRole("button", { name: "Sign in with Google" }),
    )

    expect(signIn).toHaveBeenCalledOnce()
    expect(signIn).toHaveBeenCalledWith(returnPath)
  })

  it("shows a busy button while the sign-in is under way", async () => {
    await renderSignIn("", { authState: { status: "connecting" } })

    const button = main().getByRole("button", { name: "Sign in with Google" })
    expect(button).toHaveAttribute("aria-busy", "true")
    expect(button).toHaveAttribute("aria-disabled", "true")
  })

  it("offers no way back to the roadmaps while signed out", async () => {
    await renderSignIn("?error=sign_in_failed")

    expect(
      main().queryByRole("link", { name: "Back to roadmaps" }),
    ).not.toBeInTheDocument()
  })
})

describe("a refusal (STY-109 D13)", () => {
  it.each([
    [
      "not_invited",
      "You haven't been invited",
      /ask an admin at your organisation to send you an invitation link/i,
    ],
    [
      "person_disabled",
      "Your account has been disabled",
      /Contact Digital Health and Care Wales support/,
    ],
    [
      "entra_required",
      "Microsoft sign-in is required",
      /now signs in with Microsoft/,
    ],
  ])(
    "says what %s means in a card of its own, with no sign-in button",
    async (error, heading, description) => {
      await renderSignIn(`?error=${error}&returnTo=%2Fdhcw%2Ffamilies`)

      expect(
        main().getByRole("heading", { level: 1, name: heading }),
      ).toBeInTheDocument()
      expect(main().getByText(description)).toBeInTheDocument()
      expect(
        main().queryByRole("button", { name: "Sign in with Google" }),
      ).not.toBeInTheDocument()
    },
  )

  it("offers someone uninvited another account, signing in with the validated return path", async () => {
    const { user, signIn } = await renderSignIn(
      "?error=not_invited&returnTo=%2Fdhcw%2Ffamilies",
    )

    await user.click(
      main().getByRole("button", { name: "Try a different account" }),
    )

    expect(signIn).toHaveBeenCalledExactlyOnceWith("/dhcw/families")
  })

  it.each(["person_disabled", "entra_required"])(
    "offers no other account after %s, which would only be refused again",
    async (error) => {
      await renderSignIn(`?error=${error}`)

      expect(
        main().queryByRole("button", { name: "Try a different account" }),
      ).not.toBeInTheDocument()
    },
  )

  it.each(["not_invited", "person_disabled", "entra_required"])(
    "links %s back to sign in, keeping where to return, with the refusal cleared",
    async (error) => {
      const { user, location } = await renderSignIn(
        `?error=${error}&returnTo=%2Fdhcw%2Ffamilies`,
      )

      const back = main().getByRole("link", { name: "Back to sign in" })
      expect(back).toHaveAttribute("href", expect.stringContaining("/sign-in"))
      expect(back.getAttribute("href")).toContain("returnTo=%2Fdhcw%2Ffamilies")
      expect(back.getAttribute("href")).not.toContain("error")

      await user.click(back)

      await waitFor(() => {
        expect(location().search.error).toBeUndefined()
      })
      expect(location().pathname).toBe("/sign-in")
      expect(location().search.returnTo).toBe("/dhcw/families")
      expect(
        main().getByRole("button", { name: "Sign in with Google" }),
      ).toBeInTheDocument()
    },
  )

  it("lets a signed-in person back to the roadmaps from a refusal", async () => {
    await renderSignIn("?error=not_invited", {
      authState: apiConnected(),
    })

    expect(
      main().getByRole("link", { name: "Back to roadmaps" }),
    ).toHaveAttribute("href", "/")
  })
})

describe("a sign-in that did not finish (STY-109 D13)", () => {
  it("says calmly, in a note, that the sign-in was cancelled", async () => {
    await renderSignIn("?error=sign_in_cancelled")

    expect(main().getByRole("note")).toHaveTextContent(
      "Sign-in was cancelled before it finished.",
    )
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Sign in with Google" }),
    ).toBeInTheDocument()
  })

  it.each(["sign_in_failed", "oops", "<script>alert(1)</script>", "__proto__"])(
    "says only that sign-in failed for %s, never echoing it",
    async (error) => {
      await renderSignIn(`?error=${encodeURIComponent(error)}`)

      const alert = main().getByRole("alert")
      expect(alert).toHaveTextContent("Couldn't sign you in")
      expect(alert).toHaveTextContent(
        "Sign-in didn't finish. Try signing in again.",
      )
      expect(document.body).not.toHaveTextContent(error)
      expect(
        main().getByRole("button", { name: "Sign in with Google" }),
      ).toBeInTheDocument()
    },
  )

  it.each(["sign_in_failed", "sign_in_cancelled"])(
    "removes ?error=%s on dismissing the notice, replacing the entry and keeping returnTo",
    async (error) => {
      const { user, router, location } = await renderSignIn(
        `?error=${error}&returnTo=%2Fdhcw%2Ffamilies`,
      )
      const before = router.history.length

      await user.click(main().getByRole("button", { name: "Dismiss message" }))

      await waitFor(() => {
        expect(location().search.error).toBeUndefined()
      })
      expect(location().search.returnTo).toBe("/dhcw/families")
      expect(router.history.length).toBe(before)
      expect(main().queryByRole("alert")).not.toBeInTheDocument()
      expect(main().queryByRole("note")).not.toBeInTheDocument()
    },
  )

  it("clears ?error= as it signs in again, with the validated return path", async () => {
    const { user, signIn, location } = await renderSignIn(
      "?error=sign_in_failed&returnTo=%2Faccount",
    )

    await user.click(
      main().getByRole("button", { name: "Sign in with Google" }),
    )

    expect(signIn).toHaveBeenCalledExactlyOnceWith("/account")
    await waitFor(() => {
      expect(location().search.error).toBeUndefined()
    })
    expect(location().search.returnTo).toBe("/account")
  })

  it("signs in again with nothing to return to when the page had none", async () => {
    const { user, signIn, location } = await renderSignIn(
      "?error=sign_in_failed",
    )

    await user.click(
      main().getByRole("button", { name: "Sign in with Google" }),
    )

    expect(signIn).toHaveBeenCalledExactlyOnceWith(undefined)
    await waitFor(() => {
      expect(location().search.error).toBeUndefined()
    })
  })
})

describe("the sign-in page in Welsh (STY-109 D13)", () => {
  it("is Welsh throughout, a failure included", async () => {
    await renderSignIn("?error=sign_in_failed", { language: "cy" })

    expect(
      main().getByRole("heading", {
        level: 1,
        name: "Mewngofnodi i'r Golygydd Mapiau Trywydd",
      }),
    ).toBeInTheDocument()
    expect(main().getByRole("alert")).toHaveTextContent(
      "Doedd dim modd eich mewngofnodi",
    )
    expect(
      main().getByRole("button", { name: "Mewngofnodi gyda Google" }),
    ).toBeInTheDocument()
    expect(
      main().getByText(
        "Mae mynediad drwy wahoddiad gan weinyddwr yn eich sefydliad.",
      ),
    ).toBeInTheDocument()
  })
})
