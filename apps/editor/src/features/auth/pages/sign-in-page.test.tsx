import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { AuthState, SignInProviders } from "@/domain/auth/auth-client"
import { apiConnected } from "@/domain/auth/testing/test-api-session"
import type { Language } from "@/i18n"
import { renderWithProviders } from "@/test/render-with-providers"

const signedOut: AuthState = { status: "ready" }

const BOTH: SignInProviders = {
  status: "loaded",
  providers: ["google", "local_mock"],
}

async function renderSignIn(
  search = "",
  {
    authState = signedOut,
    language = "en",
    providers,
  }: {
    authState?: AuthState
    language?: Language
    providers?: SignInProviders
  } = {},
) {
  const rendered = await renderWithProviders({
    authMode: "api",
    authState,
    signInProviders: providers,
    path: `/sign-in${search}`,
    language,
  })
  const { authClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected an API client")
  return {
    ...rendered,
    authClient,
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
    expect(signIn).toHaveBeenCalledWith("google", returnPath)
  })

  it("offers a button for each provider the API enables, in its order, signing in with the one pressed (STY-123 S1)", async () => {
    const { user, signIn } = await renderSignIn("?returnTo=%2Faccount", {
      providers: BOTH,
    })

    expect(
      main()
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Sign in with Google", "Sign in with the test provider"])
    await user.click(
      main().getByRole("button", { name: "Sign in with the test provider" }),
    )

    expect(signIn).toHaveBeenCalledExactlyOnceWith("local_mock", "/account")
  })

  it("offers nothing to press while it learns the providers", async () => {
    await renderSignIn("", { providers: { status: "loading" } })

    expect(main().queryByRole("button")).not.toBeInTheDocument()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })

  it("says it couldn't load sign-in, with Try again, when the API can't say which providers it enables, or enables none (STY-123 S1)", async () => {
    const { user, authClient } = await renderSignIn("", {
      providers: { status: "unavailable" },
    })

    const alert = main().getByRole("alert")
    expect(alert).toHaveTextContent("Couldn't load sign-in")
    expect(alert).toHaveTextContent(
      "Check your internet connection and try again. If it keeps happening, contact Digital Health and Care Wales support.",
    )
    expect(
      main().queryByRole("button", { name: /^Sign in with/ }),
    ).not.toBeInTheDocument()

    await user.click(within(alert).getByRole("button", { name: "Try again" }))
    expect(authClient.refreshProviders).toHaveBeenCalledOnce()

    // Asking again: the notice stays, its Try again busy, until the API answers.
    act(() => {
      authClient.setProviders({ status: "loading" })
    })
    const retry = within(main().getByRole("alert")).getByRole("button", {
      name: "Try again",
    })
    expect(retry).toHaveAttribute("aria-busy", "true")
    expect(retry).toHaveAttribute("aria-disabled", "true")

    act(() => {
      authClient.setProviders({ status: "loaded", providers: ["google"] })
    })
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Sign in with Google" }),
    ).toBeEnabled()
  })

  it("shows the busy sign-in on the button pressed alone", async () => {
    const { user, authClient } = await renderSignIn("", { providers: BOTH })

    await user.click(
      main().getByRole("button", { name: "Sign in with the test provider" }),
    )
    act(() => {
      authClient.setState({ status: "connecting" })
    })

    expect(
      main().getByRole("button", { name: "Sign in with the test provider" }),
    ).toHaveAttribute("aria-busy", "true")
    const google = main().getByRole("button", { name: "Sign in with Google" })
    expect(google).toHaveAttribute("aria-busy", "false")
    expect(google).toHaveAttribute("aria-disabled", "true")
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

    expect(signIn).toHaveBeenCalledExactlyOnceWith("google", "/dhcw/families")
  })

  it("offers someone uninvited each provider the API enables, by name, when it enables several (STY-123 S1)", async () => {
    const { user, signIn } = await renderSignIn("?error=not_invited", {
      providers: BOTH,
    })

    expect(
      main().queryByRole("button", { name: "Try a different account" }),
    ).not.toBeInTheDocument()
    await user.click(
      main().getByRole("button", { name: "Sign in with the test provider" }),
    )

    expect(signIn).toHaveBeenCalledExactlyOnceWith("local_mock", undefined)
    expect(
      main().getByRole("button", { name: "Sign in with Google" }),
    ).toBeInTheDocument()
  })

  it("offers someone uninvited no account to try while no provider is known (STY-123 S1)", async () => {
    await renderSignIn("?error=not_invited", {
      providers: { status: "unavailable" },
    })

    expect(main().queryByRole("button")).not.toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Back to sign in" }),
    ).toBeInTheDocument()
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

    expect(signIn).toHaveBeenCalledExactlyOnceWith("google", "/account")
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

    expect(signIn).toHaveBeenCalledExactlyOnceWith("google", undefined)
    await waitFor(() => {
      expect(location().search.error).toBeUndefined()
    })
  })
})

describe("the sign-in page in Welsh (STY-109 D13)", () => {
  it("says in Welsh that it couldn't load sign-in (STY-123 S1)", async () => {
    await renderSignIn("", {
      language: "cy",
      providers: { status: "unavailable" },
    })

    const alert = main().getByRole("alert")
    expect(alert).toHaveTextContent("Doedd dim modd llwytho'r mewngofnodi")
    expect(alert).toHaveTextContent(
      "Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni. Os yw hyn yn dal i ddigwydd, cysylltwch â thîm cymorth Iechyd a Gofal Digidol Cymru.",
    )
    expect(
      within(alert).getByRole("button", { name: "Rhoi cynnig arall arni" }),
    ).toBeInTheDocument()
  })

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
