import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { ApiSession } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import {
  createControlledScratchRepository,
  written,
} from "@/features/roadmaps/editing/testing/controlled-scratch-repository"
import type { Language } from "@/i18n"
import { flushMicrotasks } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
const T1 = Date.parse("2026-12-18T10:00:00.000Z")
const roadmaps = [
  createTestRoadmap("producta", "Product A", {
    itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
    canEdit: true,
  }),
  createTestRoadmap("productb", "Product B", {
    itemsLocation: "0190f1c2-0000-7000-8000-000000000011",
    canEdit: true,
  }),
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

async function renderAccount(
  session: ApiSession = createTestApiSession(),
  { language = "en" }: { language?: Language } = {},
) {
  const rendered = await renderWithProviders({
    authMode: "api",
    authState: apiConnected(session),
    path: "/account",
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
  it("names the person and their organisation, and leads back to the roadmaps", async () => {
    await renderAccount()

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
    ).toHaveAttribute("href", "/dhcw")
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
    async (systemKey, name, summary) => {
      // Named otherwise, so the words come from the catalogue and not from the API.
      await renderAccount(sessionWithRole({ systemKey, name: "Custom label" }))

      expect(main().getByText(name)).toBeInTheDocument()
      expect(main().getByText(summary)).toBeInTheDocument()
      expect(main().queryByText("Custom label")).not.toBeInTheDocument()
    },
  )

  it("shows a role it has no words for as the API names it, with no summary", async () => {
    await renderAccount(
      sessionWithRole({ systemKey: "auditor", name: "Auditor" }),
    )

    expect(main().getByText("Auditor")).toBeInTheDocument()
    const role = main().getByText("Role").closest("dl")
    expect(role?.querySelectorAll("dd")).toHaveLength(1)
  })

  it("says a person with no organisation has none, and leads back to /, in the header-only shell", async () => {
    await renderAccount(createTestApiSession({ memberships: [] }))

    expect(
      main().getByText("You aren't a member of an organisation yet."),
    ).toBeInTheDocument()
    expect(main().getByRole("link", { name: "Back" })).toHaveAttribute(
      "href",
      "/",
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

  it("lists each identity with its provider, its own email and when it last signed in", async () => {
    await renderAccount(createTestApiSession({ identities }))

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
    const { user, signOutAll } = await renderAccount()

    await user.click(
      main().getByRole("button", { name: "Sign out everywhere" }),
    )

    const dialog = await screen.findByRole("alertdialog", {
      name: "Sign out everywhere?",
    })
    expect(dialog).toHaveAccessibleDescription(
      "This ends your Roadmap Editor sessions on every browser and device, including this tab. Any private edits already synced stay safe on your account.",
    )
    expect(dialog).not.toHaveTextContent("unsynced edits")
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
    const { user, signOutAll } = await renderAccount()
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
      "1 roadmap has unsynced edits in this tab. They'll be discarded, and this can't be undone.",
    ],
    [
      ["producta", "productb"],
      "2 roadmaps have unsynced edits in this tab. They'll be discarded, and this can't be undone.",
    ],
  ])(
    "says how many roadmaps' changes it discards, for %j",
    async (changed, sentence) => {
      const { user, heldState } = await renderAccount()
      act(() => {
        for (const id of changed) {
          const roadmap = roadmaps.find((each) => each.id === id)
          if (!roadmap) throw new Error(`No roadmap ${id}`)
          heldState.pendingChanges
            .storeFor("dhcw")
            .update(id, () =>
              editRoadmap(NO_CHANGES, roadmap, { title: `${id} edited` }),
            )
        }
      })

      await user.click(
        main().getByRole("button", { name: "Sign out everywhere" }),
      )

      expect(await screen.findByRole("alertdialog")).toHaveTextContent(sentence)
    },
  )

  it("omits the discard warning once private edits are synced to the server (STY-198 S1)", async () => {
    const scratchDouble = createControlledScratchRepository()
    const rendered = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      path: "/account",
      roadmaps,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    })
    const [first] = roadmaps
    if (!first) throw new Error("Expected roadmap")
    const controller = rendered.heldState.scratchSync.controllerFor(
      "dhcw",
      first.id,
    )
    await act(async () => {
      const hyd = controller?.hydrate(first, [])
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
      await hyd
      rendered.heldState.pendingChanges
        .storeFor("dhcw")
        .update(first.id, () =>
          editRoadmap(NO_CHANGES, first, { title: "Synced on server" }),
        )
      await flushMicrotasks()
      scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
      await flushMicrotasks()
    })

    const user = userEvent.setup()
    await user.click(
      main().getByRole("button", { name: "Sign out everywhere" }),
    )
    const dialog = await screen.findByRole("alertdialog", {
      name: "Sign out everywhere?",
    })
    expect(dialog).toHaveAccessibleDescription(
      "This ends your Roadmap Editor sessions on every browser and device, including this tab. Any private edits already synced stay safe on your account.",
    )
    expect(dialog).not.toHaveTextContent("unsynced edits")
  })
})

describe("the Account page in Welsh", () => {
  it("is Welsh throughout, the role included", async () => {
    await renderAccount(sessionWithRole({ systemKey: "product_lead" }), {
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
  it("shows none of the account's details, only a way to sign in again", async () => {
    await renderWithProviders({
      authMode: "api",
      authState: { status: "expired", session: createTestApiSession() },
      path: "/account",
    })

    const page = within(screen.getByRole("main"))
    expect(
      page.getByText(
        "Your session has expired. Sign in again to see your account.",
      ),
    ).toBeInTheDocument()
    expect(
      page.getByRole("link", { name: /^Sign in again/ }),
    ).toBeInTheDocument()
    expect(page.queryByText("Sign-in methods")).not.toBeInTheDocument()
    expect(
      page.queryByRole("button", { name: "Sign out everywhere" }),
    ).not.toBeInTheDocument()
  })
})
