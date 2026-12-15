import { screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import type { ApiSession } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import type { Language } from "@/i18n"
import { renderWithProviders } from "@/test/render-with-providers"

import AccountPage from "./account-page.svelte"

const roadmaps = [
  createTestRoadmap("producta", "Product A"),
  createTestRoadmap("productb", "Product B"),
]

/** A local time, so the page's own local formatting reads the same on any host. */
const LAST_SIGN_IN = new Date(2026, 4, 12, 9, 5).getTime()

function sessionWithRole(role: Partial<ApiSession["memberships"][0]["role"]>) {
  const [membership] = createTestApiSession().memberships
  if (!membership) throw new Error("The test session has a membership")
  return createTestApiSession({
    memberships: [{ ...membership, role: { ...membership.role, ...role } }],
  })
}

function renderAccount(
  session: ApiSession = createTestApiSession(),
  { language = "en" }: { language?: Language } = {},
) {
  const rendered = renderWithProviders(AccountPage, {
    authMode: "api",
    authState: apiConnected(session),
    url: "/account",
    routeId: "/account",
    // Listed, so a read keeps the changes a test makes to a roadmap.
    roadmaps,
    language,
  })
  const { authClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected an API client")
  return {
    ...rendered,
    signOutAll: authClient.signOutAll,
    user: userEvent.setup(),
  }
}

function main() {
  return within(screen.getByRole("main"))
}

describe("the Account page's profile (STY-109 D19)", () => {
  it("names the person and their organisation, and leads back to the roadmaps", () => {
    renderAccount()

    expect(
      main().getByRole("heading", { level: 1, name: "Account" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("heading", { level: 2, name: "Alex Lead" }),
    ).toBeInTheDocument()
    expect(
      main().getByText("Digital Health and Care Wales"),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Back to roadmaps" }),
    ).toHaveAttribute("href", "#/dhcw")
  })

  it.each([
    [
      "admin",
      "Admin",
      "Manage members, roles and lists, and edit and publish all your organisation's roadmaps.",
    ],
    [
      "product_lead",
      "Product lead",
      "Create, edit and publish roadmaps you're assigned to, and view all your organisation's roadmaps.",
    ],
    [
      "viewer",
      "Viewer",
      "View all your organisation's roadmaps, including unpublished roadmaps.",
    ],
  ])(
    "says a shipped %s role in plain words, with what it lets them do",
    (systemKey, name, summary) => {
      // Named otherwise, so the words come from the catalogue and not from the API.
      renderAccount(sessionWithRole({ systemKey, name: "Custom label" }))

      expect(main().getByText(name)).toBeInTheDocument()
      expect(main().getByText(summary)).toBeInTheDocument()
      expect(main().queryByText("Custom label")).not.toBeInTheDocument()
    },
  )

  it("shows a role it has no words for as the API names it, with no summary", () => {
    renderAccount(sessionWithRole({ systemKey: "auditor", name: "Auditor" }))

    expect(main().getByText("Auditor")).toBeInTheDocument()
    const role = main().getByText("Role").closest("dl")
    expect(role?.querySelectorAll("dd")).toHaveLength(1)
  })

  it("says a person with no organisation has none, and leads back to /, in the header-only shell", () => {
    renderAccount(createTestApiSession({ memberships: [] }))

    expect(
      main().getByText("You aren't a member of an organisation yet."),
    ).toBeInTheDocument()
    expect(main().getByRole("link", { name: "Back" })).toHaveAttribute(
      "href",
      "#/",
    )
    expect(
      main().queryByRole("link", { name: "Back to roadmaps" }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument()
  })
})

describe("the Account page's sign-in methods (STY-109 D19)", () => {
  const identities: ApiSession["identities"] = [
    {
      id: "identity-1",
      provider: "google",
      email: "alex@example.test",
      lastSignInAt: LAST_SIGN_IN,
      linkedAt: LAST_SIGN_IN - 86_400_000,
    },
    {
      id: "identity-2",
      provider: "entra",
      email: "alex@work.example.test",
      lastSignInAt: null,
      linkedAt: LAST_SIGN_IN - 86_400_000,
    },
  ]

  it("lists each identity with its provider, its own email and when it last signed in", () => {
    renderAccount(createTestApiSession({ identities }))

    const methods = within(
      main().getByRole("region", { name: "Sign-in methods" }),
    )
    const [google, entra] = methods.getAllByRole("listitem")
    expect(google).toHaveTextContent("Google")
    expect(google).toHaveTextContent("alex@example.test")
    // The date as the person's own clock reads it, `HH:MM`.
    expect(google).toHaveTextContent(/Last signed in .*12.*2026 at 09:05$/)
    expect(entra).toHaveTextContent("Microsoft")
    expect(entra).toHaveTextContent("alex@work.example.test")
    expect(entra).toHaveTextContent("Not used to sign in yet")
    expect(entra).not.toHaveTextContent("Last signed in")
  })
})

describe("signing out everywhere (STY-109 D10)", () => {
  it("asks first, saying nothing of changes when none are pending in this tab, and signs out everywhere only when confirmed", async () => {
    const { user, signOutAll } = renderAccount()

    await user.click(
      main().getByRole("button", { name: "Sign out everywhere" }),
    )

    const dialog = await screen.findByRole("alertdialog", {
      name: "Sign out everywhere?",
    })
    expect(dialog).toHaveAccessibleDescription(
      "This ends your Roadmap Editor sessions on every browser and device, including this tab.",
    )
    expect(dialog).not.toHaveTextContent("unpublished changes")
    expect(signOutAll).not.toHaveBeenCalled()

    await user.click(
      within(dialog).getByRole("button", { name: "Sign out everywhere" }),
    )

    expect(signOutAll).toHaveBeenCalledOnce()
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
  })

  it("does nothing when cancelled", async () => {
    const { user, signOutAll } = renderAccount()
    await user.click(
      main().getByRole("button", { name: "Sign out everywhere" }),
    )
    const dialog = await screen.findByRole("alertdialog")

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(signOutAll).not.toHaveBeenCalled()
  })

  it.each([
    [
      ["producta"],
      "1 roadmap has unpublished changes in this tab. They'll be discarded, and this can't be undone.",
    ],
    [
      ["producta", "productb"],
      "2 roadmaps have unpublished changes in this tab. They'll be discarded, and this can't be undone.",
    ],
  ])(
    "says how many roadmaps' changes it discards, for %j",
    async (changed, sentence) => {
      const { user, heldState } = renderAccount()
      for (const id of changed) {
        const roadmap = roadmaps.find((each) => each.id === id)
        if (!roadmap) throw new Error(`No roadmap ${id}`)
        heldState.pendingChanges
          .storeFor("dhcw")
          .update(id, () =>
            editRoadmap(NO_CHANGES, roadmap, { title: `${id} edited` }),
          )
      }
      flushSync()

      await user.click(
        main().getByRole("button", { name: "Sign out everywhere" }),
      )

      const dialog = await screen.findByRole("alertdialog")
      expect(dialog).toHaveAccessibleDescription(
        `This ends your Roadmap Editor sessions on every browser and device, including this tab. ${sentence}`,
      )
    },
  )
})

describe("the Account page in Welsh", () => {
  it("is Welsh throughout, the role included", () => {
    renderAccount(sessionWithRole({ systemKey: "product_lead" }), {
      language: "cy",
    })

    expect(
      main().getByRole("heading", { level: 1, name: "Cyfrif" }),
    ).toBeInTheDocument()
    expect(main().getByText("Arweinydd cynnyrch")).toBeInTheDocument()
    expect(main().getByText("Iechyd a Gofal Digidol Cymru")).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Yn ôl i'r mapiau trywydd" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Allgofnodi ym mhobman" }),
    ).toBeInTheDocument()
  })
})

describe("the Account page once the session has expired (STY-109, ADR-018 Option 15)", () => {
  it("shows none of the account's details, only a way to sign in again", () => {
    renderWithProviders(AccountPage, {
      authMode: "api",
      authState: { status: "expired", session: createTestApiSession() },
      url: "/account",
      routeId: "/account",
    })

    const pageMain = within(screen.getByRole("main"))
    expect(
      pageMain.getByText(
        "Your session has expired. Sign in again to see your account.",
      ),
    ).toBeInTheDocument()
    expect(
      pageMain.getByRole("link", { name: /^Sign in again/ }),
    ).toBeInTheDocument()
    expect(pageMain.queryByText("Sign-in methods")).not.toBeInTheDocument()
    expect(
      pageMain.queryByRole("button", { name: "Sign out everywhere" }),
    ).not.toBeInTheDocument()
  })
})
