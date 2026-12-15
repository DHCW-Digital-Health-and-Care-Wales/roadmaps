import { screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import { page } from "$app/state"
import type { AuthState, SignInProviders } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
  GOOGLE_PROVIDER,
  MOCK_PROVIDER,
} from "@/domain/auth/testing/test-api-session"
import type { Language } from "@/i18n"
import { parseHashRouteUrl } from "@/lib/hash-route-url"
import { gotoCalls, setMockPage } from "@/test/kit-mocks.svelte.ts"
import { renderWithProviders } from "@/test/render-with-providers"

import { validateSignInSearch } from "../route-guards"
import SignInPage from "./sign-in-page.svelte"

const signedOut: AuthState = { status: "ready" }

const BOTH: SignInProviders = {
  status: "loaded",
  providers: [GOOGLE_PROVIDER, MOCK_PROVIDER],
}

function renderSignIn(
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
  const rendered = renderWithProviders(SignInPage, {
    authMode: "api",
    authState,
    signInProviders: providers,
    url: `/sign-in${search}`,
    routeId: "/(gate)/sign-in",
    data: { shell: "gate" },
    language,
  })
  const { authClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected an API client")
  return {
    ...rendered,
    authClient,
    signIn: authClient.signIn,
    user: userEvent.setup(),
    location: () => {
      const parsed = parseHashRouteUrl(page.url)
      return {
        pathname: parsed.pathname,
        search: validateSignInSearch(parsed.searchParams),
      }
    },
  }
}

function main() {
  return within(screen.getByRole("main"))
}

describe("the sign-in card (STY-109 D11)", () => {
  it("offers the provider's button and says access is by invitation", () => {
    renderSignIn()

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
    const { user, signIn } = renderSignIn(search)

    await user.click(
      main().getByRole("button", { name: "Sign in with Google" }),
    )

    expect(signIn).toHaveBeenCalledOnce()
    expect(signIn).toHaveBeenCalledWith("google", returnPath)
  })

  it("offers a button for each provider the API enables, in its order, signing in with the one pressed (STY-123 S1)", async () => {
    const { user, signIn } = renderSignIn("?returnTo=%2Faccount", {
      providers: BOTH,
    })

    expect(
      main()
        .getAllByRole("button")
        .map((button) => button.textContent.trim()),
    ).toEqual(["Sign in with Google", "Sign in with the test provider"])
    await user.click(
      main().getByRole("button", { name: "Sign in with the test provider" }),
    )

    expect(signIn).toHaveBeenCalledExactlyOnceWith("local_mock", "/account")
  })

  it("offers nothing to press while it learns the providers", () => {
    renderSignIn("", { providers: { status: "loading" } })

    expect(main().queryByRole("button")).not.toBeInTheDocument()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })

  it("says it couldn't load sign-in, with Try again, when the API can't say which providers it enables, or enables none (STY-123 S1)", async () => {
    const { user, authClient } = renderSignIn("", {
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
    authClient.setProviders({ status: "loading" })
    flushSync()
    const retry = within(main().getByRole("alert")).getByRole("button", {
      name: "Try again",
    })
    expect(retry).toHaveAttribute("aria-busy", "true")
    expect(retry).toHaveAttribute("aria-disabled", "true")

    authClient.setProviders({
      status: "loaded",
      providers: [GOOGLE_PROVIDER],
    })
    flushSync()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Sign in with Google" }),
    ).toBeEnabled()
  })

  it("shows the busy sign-in on the button pressed alone", async () => {
    const { user, authClient } = renderSignIn("", { providers: BOTH })

    await user.click(
      main().getByRole("button", { name: "Sign in with the test provider" }),
    )
    authClient.setState({ status: "connecting" })
    flushSync()

    expect(
      main().getByRole("button", { name: "Sign in with the test provider" }),
    ).toHaveAttribute("aria-busy", "true")
    const google = main().getByRole("button", { name: "Sign in with Google" })
    expect(google).toHaveAttribute("aria-busy", "false")
    expect(google).toHaveAttribute("aria-disabled", "true")
  })

  it("shows a busy button while the sign-in is under way", () => {
    renderSignIn("", { authState: { status: "connecting" } })

    const button = main().getByRole("button", { name: "Sign in with Google" })
    expect(button).toHaveAttribute("aria-busy", "true")
    expect(button).toHaveAttribute("aria-disabled", "true")
  })

  it("offers no way back to the roadmaps while signed out", () => {
    renderSignIn("?error=sign_in_failed")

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
    (error, heading, description) => {
      renderSignIn(`?error=${error}&returnTo=%2Fdhcw%2Ffamilies`)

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
    const { user, signIn } = renderSignIn(
      "?error=not_invited&returnTo=%2Fdhcw%2Ffamilies",
    )

    await user.click(
      main().getByRole("button", { name: "Try a different account" }),
    )

    expect(signIn).toHaveBeenCalledExactlyOnceWith("google", "/dhcw/families")
  })

  it("offers someone uninvited each provider the API enables, by name, when it enables several (STY-123 S1)", async () => {
    const { user, signIn } = renderSignIn("?error=not_invited", {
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

  it("offers someone uninvited no account to try while no provider is known (STY-123 S1)", () => {
    renderSignIn("?error=not_invited", {
      providers: { status: "unavailable" },
    })

    expect(main().queryByRole("button")).not.toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Back to sign in" }),
    ).toBeInTheDocument()
  })

  it.each(["person_disabled", "entra_required"])(
    "offers no other account after %s, which would only be refused again",
    (error) => {
      renderSignIn(`?error=${error}`)

      expect(
        main().queryByRole("button", { name: "Try a different account" }),
      ).not.toBeInTheDocument()
    },
  )

  it.each(["not_invited", "person_disabled", "entra_required"])(
    "links %s back to sign in, keeping where to return, with the refusal cleared",
    (error) => {
      const { location } = renderSignIn(
        `?error=${error}&returnTo=%2Fdhcw%2Ffamilies`,
      )

      const back = main().getByRole("link", { name: "Back to sign in" })
      expect(back).toHaveAttribute("href", expect.stringContaining("/sign-in"))
      expect(back.getAttribute("href")).toContain("returnTo=%2Fdhcw%2Ffamilies")
      expect(back.getAttribute("href")).not.toContain("error")

      setMockPage({ url: back.getAttribute("href") ?? "#/sign-in" })
      flushSync()

      expect(location().search.error).toBeUndefined()
      expect(location().pathname).toBe("/sign-in")
      expect(location().search.returnTo).toBe("/dhcw/families")
      expect(
        main().getByRole("button", { name: "Sign in with Google" }),
      ).toBeInTheDocument()
    },
  )

  it("lets a signed-in person back to the roadmaps from a refusal", () => {
    renderSignIn("?error=not_invited", {
      authState: apiConnected(),
    })

    expect(
      main().getByRole("link", { name: "Back to roadmaps" }),
    ).toHaveAttribute("href", "#/")
  })
})

describe("an invitation's sign-in, ended at the callback (STY-112 S3, D6, D8, D10, D16)", () => {
  it.each([
    [
      "invitation_unavailable",
      "This invitation link can't be used",
      "The link may have expired, been cancelled or already been used. Ask whoever sent you the link to send a new one.",
    ],
    [
      "invitation_sign_in_cancelled",
      "Open your invitation link again",
      "This page can't keep your invitation after a refresh or once you leave it. Open the link from your message again to accept it.",
    ],
    [
      "invitation_sign_in_failed",
      "Open your invitation link again",
      "This page can't keep your invitation after a refresh or once you leave it. Open the link from your message again to accept it.",
    ],
  ])(
    "shows %s's own card, offering no sign-in but back to sign in",
    (code, title, description) => {
      renderSignIn(`?error=${code}`)

      expect(
        main().getByRole("heading", { level: 1, name: title }),
      ).toBeInTheDocument()
      expect(main().getByText(description)).toBeInTheDocument()
      expect(main().queryByRole("button")).not.toBeInTheDocument()
      expect(
        main().getByRole("link", { name: "Back to sign in" }),
      ).toHaveAttribute("href", "#/sign-in")
    },
  )

  it("tells someone who signed in with another account to open the link again, offering no sign-in at all (D6)", () => {
    renderSignIn("?error=invitation_email_mismatch")

    expect(
      main().getByRole("heading", {
        level: 1,
        name: "That account doesn't match this invitation",
      }),
    ).toBeInTheDocument()
    const steps = main().getByRole("list", {
      name: "To accept your invitation",
    })
    expect(
      within(steps)
        .getAllByRole("listitem")
        .map((step) => step.textContent.trim()),
    ).toEqual([
      "Open the original invitation link from the message you were sent.",
      "Sign in with the account for the invited email address.",
    ])
    expect(
      main().queryByText("This sign-in didn't use your invitation."),
    ).not.toBeInTheDocument()
    expect(main().queryByRole("button")).not.toBeInTheDocument()
    expect(main().queryByRole("link")).not.toBeInTheDocument()
  })

  it.each([
    "invitation_unavailable",
    "invitation_email_mismatch",
    "invitation_sign_in_cancelled",
  ])(
    "lets someone signed in back to their roadmaps from %s, and not to sign in (D16)",
    (code) => {
      renderSignIn(`?error=${code}`, { authState: apiConnected() })

      expect(
        main().getByRole("link", { name: "Back to roadmaps" }),
      ).toHaveAttribute("href", "#/")
      expect(
        main().queryByRole("link", { name: "Back to sign in" }),
      ).not.toBeInTheDocument()
    },
  )

  it("is Welsh throughout", () => {
    renderSignIn("?error=invitation_unavailable", { language: "cy" })

    expect(
      main().getByRole("heading", {
        level: 1,
        name: "Does dim modd defnyddio'r ddolen wahoddiad hon",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Yn ôl i fewngofnodi" }),
    ).toBeInTheDocument()
  })
})

describe("the way back for someone signed in with no organisation (STY-112 D16)", () => {
  it.each(["?error=not_invited", "?error=sign_in_failed"])(
    "goes to their account from %s, not to roadmaps they don't have",
    (search) => {
      renderSignIn(search, {
        authState: apiConnected(createTestApiSession({ memberships: [] })),
      })

      expect(
        main().getByRole("link", { name: "Go to your account" }),
      ).toHaveAttribute("href", "#/account")
      expect(
        main().queryByRole("link", { name: "Back to roadmaps" }),
      ).not.toBeInTheDocument()
    },
  )
})

describe("a sign-in that did not finish (STY-109 D13)", () => {
  it("says calmly, in a note, that the sign-in was cancelled", () => {
    renderSignIn("?error=sign_in_cancelled")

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
    (error) => {
      renderSignIn(`?error=${encodeURIComponent(error)}`)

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
      const { user, location } = renderSignIn(
        `?error=${error}&returnTo=%2Fdhcw%2Ffamilies`,
      )

      await user.click(main().getByRole("button", { name: "Dismiss message" }))

      await waitFor(() => {
        expect(location().search.error).toBeUndefined()
      })
      expect(location().search.returnTo).toBe("/dhcw/families")
      expect(gotoCalls.at(-1)?.options).toEqual({
        replace: true,
        reset: false,
      })
      expect(main().queryByRole("alert")).not.toBeInTheDocument()
      expect(main().queryByRole("note")).not.toBeInTheDocument()
    },
  )

  it.each([
    [
      "the validated return path",
      "?error=sign_in_failed&returnTo=%2Faccount",
      "/account",
    ],
    [
      "nothing to return to when the page had none",
      "?error=sign_in_failed",
      undefined,
    ],
  ])(
    "clears ?error= as it signs in again, with %s",
    async (_returning, search, returnTo) => {
      const { user, signIn, location } = renderSignIn(search)

      await user.click(
        main().getByRole("button", { name: "Sign in with Google" }),
      )

      expect(signIn).toHaveBeenCalledExactlyOnceWith("google", returnTo)
      await waitFor(() => {
        expect(location().search.error).toBeUndefined()
      })
      expect(location().search.returnTo).toBe(returnTo)
    },
  )
})

describe("the sign-in page in Welsh (STY-109 D13)", () => {
  it("says in Welsh that it couldn't load sign-in (STY-123 S1)", () => {
    renderSignIn("", {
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

  it("is Welsh throughout, a failure included", () => {
    renderSignIn("?error=sign_in_failed", { language: "cy" })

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
