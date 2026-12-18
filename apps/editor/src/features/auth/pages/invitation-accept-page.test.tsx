import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type {
  ApiAuthClient,
  AuthState,
  SignInProviders,
} from "@/domain/auth/auth-client"
import type { InvitationPreview, RedeemOutcome } from "@/domain/auth/invitation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  apiConnected,
  createTestApiSession,
  GOOGLE_PROVIDER,
  MOCK_PROVIDER,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapScratchRepositoryFor } from "@/domain/roadmap/roadmap-scratch-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import {
  createControlledScratchRepository,
  hydrateControllerAbsent,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  syncRoadmapEdit,
  written,
} from "@/features/roadmaps/editing/testing/controlled-scratch-repository"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

import { createInvitationTokenStore } from "../invitation-token"

const TOKEN = "kT3v0q-invitation-token-for-tests_0123456789"

const INVITATION: InvitationPreview = {
  tenant: {
    slug: "dhcw",
    name: {
      en: "Digital Health and Care Wales",
      cy: "Iechyd a Gofal Digidol Cymru",
    },
  },
  invitedBy: "Gareth Davies",
  role: { name: "Product Lead", systemKey: "product_lead" },
  provider: "google",
  // Midday, so the date is the same in any time zone the test runs in.
  expiresAt: Date.parse("2026-12-17T12:00:00Z"),
}

interface RenderOptions {
  authState?: AuthState
  /** Listed, so a read of the tenant's roadmaps keeps changes made to them. */
  roadmaps?: readonly Roadmap[]
  scratchRepositoryFor?: RoadmapScratchRepositoryFor
  language?: Language
  providers?: SignInProviders
  /** What the lookup answers: a preview, or a failure. */
  lookup?: InvitationPreview | AppError
}

/**
 * The invitation page, its token held once the page is up, as an in-app hash change
 * holds one, so the fake's lookup is answered first.
 */
async function renderInvitation({
  authState = { status: "ready" },
  roadmaps = [],
  scratchRepositoryFor,
  language = "en",
  providers,
  lookup = INVITATION,
}: RenderOptions = {}) {
  const tokens = createInvitationTokenStore()
  const rendered = await renderWithProviders({
    authMode: "api",
    authState,
    roadmaps,
    ...(scratchRepositoryFor ? { scratchRepositoryFor } : {}),
    signInProviders: providers,
    language,
    path: "/invitations/accept",
    invitationToken: tokens,
  })
  const { authClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected an API client")
  vi.mocked(authClient.lookupInvitation).mockImplementation(() =>
    lookup instanceof AppError
      ? Promise.reject(lookup)
      : Promise.resolve(lookup),
  )
  act(() => {
    tokens.hold(TOKEN)
  })
  return {
    ...rendered,
    authClient,
    tokens,
    user: userEvent.setup(),
  }
}

/** A redeeming sign-in left unanswered until the test answers it, and its request. */
function holdRedeeming(authClient: Pick<ApiAuthClient, "redeemInvitation">) {
  let answer: (outcome: RedeemOutcome) => void = () => undefined
  vi.mocked(authClient.redeemInvitation).mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve
    }),
  )
  return {
    answer: (outcome: RedeemOutcome) => {
      act(() => {
        answer(outcome)
      })
    },
    request: () => vi.mocked(authClient.redeemInvitation).mock.lastCall?.[0],
  }
}

function main() {
  return within(screen.getByRole("main"))
}

/** The summary list's rows, as term and definition text. */
function rows(): [string, string][] {
  const terms = main().getAllByRole("term")
  return terms.map((term) => [
    term.textContent,
    term.nextElementSibling?.textContent ?? "",
  ])
}

async function findPreview() {
  return main().findByRole("heading", { level: 1, name: "You've been invited" })
}

describe("an invitation's preview (STY-112 S1, Design 1B, D5–D7)", () => {
  it("shows the organisation, who invited them, the role and its expiry, with Accept and sign in", async () => {
    await renderInvitation()

    await findPreview()
    expect(rows()).toEqual([
      ["Organisation", "Digital Health and Care Wales"],
      ["Invited by", "Gareth Davies"],
      [
        "Role",
        "Product leadCreate, edit and publish roadmaps you're assigned to, and view all your organisation's roadmaps.",
      ],
      ["Expires", "17 December 2026"],
    ])
    expect(
      main().getByRole("button", { name: "Accept and sign in with Google" }),
    ).toBeEnabled()
    expect(
      main().getByText(
        "You'll need to sign in with the invited email address.",
      ),
    ).toBeInTheDocument()
    expect(main().queryByRole("note")).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(TOKEN)
  })

  it("names no inviter for a platform job's invitation (D6)", async () => {
    await renderInvitation({
      lookup: {
        ...INVITATION,
        invitedBy: null,
        role: { name: "Admin", systemKey: "admin" },
      },
    })

    await findPreview()
    expect(rows().map(([term]) => term)).toEqual([
      "Organisation",
      "Role",
      "Expires",
    ])
  })

  it("summarises a Viewer's role as the Account page does (D7)", async () => {
    await renderInvitation({
      lookup: { ...INVITATION, role: { name: "Viewer", systemKey: "viewer" } },
    })

    await findPreview()
    expect(
      main().getByText(
        "View all your organisation's roadmaps, including unpublished roadmaps.",
      ),
    ).toBeInTheDocument()
  })

  it("shows a custom role by its own name, with no summary", async () => {
    await renderInvitation({
      lookup: { ...INVITATION, role: { name: "Reviewer", systemKey: null } },
    })

    await findPreview()
    expect(rows()[2]).toEqual(["Role", "Reviewer"])
  })

  it("is Welsh throughout, the organisation's Welsh name included (D1, D3)", async () => {
    await renderInvitation({ language: "cy" })

    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "Rydych wedi cael gwahoddiad",
      }),
    ).toBeInTheDocument()
    expect(rows()).toEqual([
      ["Sefydliad", "Iechyd a Gofal Digidol Cymru"],
      ["Gwahoddwyd gan", "Gareth Davies"],
      [
        "Rôl",
        "Arweinydd cynnyrchCreu, golygu a chyhoeddi'r mapiau trywydd sydd wedi'u neilltuo i chi, a gweld holl fapiau trywydd eich sefydliad.",
      ],
      ["Yn dod i ben", "17 Rhagfyr 2026"],
    ])
    expect(
      main().getByRole("button", { name: "Derbyn a mewngofnodi gyda Google" }),
    ).toBeInTheDocument()
  })

  it("marks the English name of an organisation with no Welsh as English (ADR-008)", async () => {
    await renderInvitation({
      language: "cy",
      lookup: {
        ...INVITATION,
        tenant: {
          slug: "dhcw",
          name: { en: "Digital Health and Care Wales", cy: "" },
        },
      },
    })

    await main().findByRole("heading", { level: 1 })
    expect(main().getByText("Digital Health and Care Wales")).toHaveAttribute(
      "lang",
      "en",
    )
  })

  it("says it is checking while the invitation is looked up", async () => {
    const tokens = createInvitationTokenStore()
    const { authClient } = await renderWithProviders({
      authMode: "api",
      path: "/invitations/accept",
      invitationToken: tokens,
    })
    if (authClient.mode !== "api") throw new Error("Expected an API client")
    vi.mocked(authClient.lookupInvitation).mockReturnValue(
      new Promise(() => undefined),
    )

    act(() => {
      tokens.hold(TOKEN)
    })

    expect(main().getByRole("status")).toHaveTextContent(
      "Checking your invitation…",
    )
  })
})

describe("an invitation opened while signed in (STY-112 D5, D12, D16)", () => {
  it("warns who is signed in in this browser, with a way back to their roadmaps", async () => {
    await renderInvitation({ authState: apiConnected() })

    await findPreview()
    const note = main().getByRole("note")
    expect(note).toHaveTextContent(
      "Already signed in as Alex Lead in this browser",
    )
    expect(note).toHaveTextContent(
      "Only accept if this invitation is for you. Accepting starts a fresh sign-in for the invited email address.",
    )
    expect(
      within(note).getByRole("link", { name: "Back to roadmaps" }),
    ).toHaveAttribute("href", "/")
    // The warning comes before the invitation (Design 1B).
    expect(note.compareDocumentPosition(main().getByRole("heading"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it("sends someone with no organisation to their account instead", async () => {
    await renderInvitation({
      authState: apiConnected(createTestApiSession({ memberships: [] })),
    })

    await findPreview()
    expect(
      within(main().getByRole("note")).getByRole("link", {
        name: "Go to your account",
      }),
    ).toHaveAttribute("href", "/account")
  })

  it("warns nobody whose session has expired", async () => {
    await renderInvitation({
      authState: { status: "expired", session: createTestApiSession() },
    })

    await findPreview()
    expect(main().queryByRole("note")).not.toBeInTheDocument()
  })
})

describe("accepting an invitation (STY-112 S2, D9, D12, D14)", () => {
  it("starts its sign-in with the token, landing in its organisation, showing it under way", async () => {
    const { authClient, user } = await renderInvitation()
    await findPreview()
    vi.mocked(authClient.redeemInvitation).mockReturnValue(
      new Promise(() => undefined),
    )

    await user.click(
      main().getByRole("button", { name: "Accept and sign in with Google" }),
    )

    const [request] = vi.mocked(authClient.redeemInvitation).mock.lastCall ?? []
    expect(request).toMatchObject({
      provider: "google",
      token: TOKEN,
      returnPath: "/dhcw/",
      beforeLeave: undefined,
    })
    expect(request?.signal?.aborted).toBe(false)
    expect(
      main().getByRole("button", { name: "Accept and sign in with Google" }),
    ).toHaveAttribute("aria-busy", "true")
    expect(authClient.getSnapshot()).toEqual({ status: "ready" })
  })

  it("encodes the organisation's slug in the path it lands on (D9)", async () => {
    const { authClient, user } = await renderInvitation({
      lookup: {
        ...INVITATION,
        tenant: { ...INVITATION.tenant, slug: "cwm aur" },
      },
    })
    await findPreview()

    await user.click(main().getByRole("button", { name: /^Accept/ }))

    expect(authClient.redeemInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ returnPath: "/cwm%20aur/" }),
    )
  })

  it("says the link can't be used once accepting finds it so, letting go of the token (D14)", async () => {
    const { authClient, tokens, user } = await renderInvitation()
    await findPreview()
    vi.mocked(authClient.redeemInvitation).mockResolvedValue("unavailable")

    await user.click(main().getByRole("button", { name: /^Accept/ }))

    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "This invitation link can't be used",
      }),
    ).toBeInTheDocument()
    expect(tokens.read()).toBeNull()
  })

  it("keeps the invitation when the sign-in couldn't start, saying so, so the person can try again (D14)", async () => {
    const { authClient, tokens, user } = await renderInvitation()
    await findPreview()
    vi.mocked(authClient.redeemInvitation).mockRejectedValueOnce(
      new AppError("network"),
    )

    await user.click(main().getByRole("button", { name: /^Accept/ }))

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't start sign-in")
    expect(alert).toHaveTextContent(
      "Check your internet connection and try again.",
    )
    expect(tokens.read()).toBe(TOKEN)
    const accept = main().getByRole("button", { name: /^Accept/ })
    expect(accept).toHaveAttribute("aria-busy", "false")

    await user.click(accept)

    expect(authClient.redeemInvitation).toHaveBeenCalledTimes(2)
    await waitFor(() => {
      expect(main().queryByRole("alert")).not.toBeInTheDocument()
    })
  })

  it("is no longer busy once the back-forward cache restores the page (D14)", async () => {
    const { authClient, user } = await renderInvitation()
    await findPreview()
    vi.mocked(authClient.redeemInvitation).mockResolvedValue("redirecting")
    await user.click(main().getByRole("button", { name: /^Accept/ }))

    act(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      )
    })

    expect(main().getByRole("button", { name: /^Accept/ })).toHaveAttribute(
      "aria-busy",
      "false",
    )
  })

  it("lets an attempt go when the page lets go of its token before the API answers (D14, D15)", async () => {
    const { authClient, tokens, user } = await renderInvitation()
    await findPreview()
    const redeeming = holdRedeeming(authClient)
    await user.click(main().getByRole("button", { name: /^Accept/ }))

    act(() => {
      tokens.clear()
    })
    redeeming.answer("unavailable")

    expect(redeeming.request()?.signal?.aborted).toBe(true)
    expect(tokens.getSnapshot().status).toBe("absent")
    expect(
      main().getByRole("heading", {
        level: 1,
        name: "Open your invitation link again",
      }),
    ).toBeInTheDocument()
  })

  describe("with unpublished changes in the tab (D12)", () => {
    const roadmap = createTestRoadmap("producta", "Product A")

    async function renderWithChanges() {
      const rendered = await renderInvitation({
        authState: apiConnected(),
        roadmaps: [roadmap],
      })
      act(() => {
        rendered.heldState.pendingChanges
          .storeFor("dhcw")
          .update("producta", () =>
            editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
          )
      })
      await findPreview()
      await rendered.user.click(main().getByRole("button", { name: /^Accept/ }))
      return rendered
    }

    it("asks first, saying how many roadmaps' changes go", async () => {
      const { authClient } = await renderWithChanges()

      const dialog = await screen.findByRole("alertdialog", {
        name: "Discard unsynced edits?",
      })
      expect(dialog).toHaveTextContent(
        "Accepting signs you in again in this browser, while edits saved privately stay safe. Unsynced edits to 1 roadmap in this tab will be discarded, and this can't be undone.",
      )
      expect(authClient.redeemInvitation).not.toHaveBeenCalled()
    })

    it("keeps the changes and stays when cancelled", async () => {
      const { authClient, heldState, user } = await renderWithChanges()

      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Cancel",
        }),
      )

      expect(authClient.redeemInvitation).not.toHaveBeenCalled()
      expect(heldState.pendingChanges.changedRoadmapCount()).toBe(1)
    })

    it("accepts once confirmed, letting the changes go only as the tab leaves", async () => {
      const { authClient, heldState, user } = await renderWithChanges()

      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Discard edits and accept",
        }),
      )

      expect(authClient.redeemInvitation).toHaveBeenCalledTimes(1)
      expect(heldState.pendingChanges.changedRoadmapCount()).toBe(1)
      const [{ beforeLeave }] = vi.mocked(authClient.redeemInvitation).mock
        .calls[0] ?? [{}]
      act(() => {
        beforeLeave?.()
      })
      expect(heldState.pendingChanges.changedRoadmapCount()).toBe(0)
    })

    it("skips the discard prompt once private edits are already synced to the server, sending zero DELETE (STY-198 S2)", async () => {
      const editable = createTestRoadmap("producta", "Product A", {
        canEdit: true,
      })
      const items = [
        createTestRoadmapItem("Online booking", {
          id: "0190f1c2-0000-7000-8000-0000000000a1",
        }),
      ]
      const scratch = createControlledScratchRepository()
      const { authClient, heldState, user } = await renderInvitation({
        authState: apiConnected(),
        roadmaps: [editable],
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw" ? scratch.repository : null,
      })
      const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
      await act(async () => {
        await syncRoadmapEdit(
          controller,
          scratch,
          heldState.pendingChanges.storeFor("dhcw"),
          editable,
          () => editRoadmap(NO_CHANGES, editable, { title: "Synced edit" }),
          { items },
        )
      })
      await findPreview()

      await user.click(main().getByRole("button", { name: /^Accept/ }))

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      expect(authClient.redeemInvitation).toHaveBeenCalledTimes(1)
      expect(scratch.discards).toHaveLength(0)
    })

    it("closes the discard prompt and proceeds automatically once the last in-flight edit finishes syncing (STY-198 S2)", async () => {
      const editable = createTestRoadmap("producta", "Product A", {
        canEdit: true,
      })
      const scratch = createControlledScratchRepository()
      const { authClient, heldState, user } = await renderInvitation({
        authState: apiConnected(),
        roadmaps: [editable],
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw" ? scratch.repository : null,
      })
      const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
      await act(async () => {
        await hydrateControllerAbsent(controller, scratch, editable, [])
        heldState.pendingChanges
          .storeFor("dhcw")
          .update("producta", () =>
            editRoadmap(NO_CHANGES, editable, { title: "In-flight edit" }),
          )
        await flushMicrotasks()
      })
      await findPreview()

      await user.click(main().getByRole("button", { name: /^Accept/ }))
      expect(
        await screen.findByRole("alertdialog", {
          name: "Discard unsynced edits?",
        }),
      ).toBeInTheDocument()
      expect(authClient.redeemInvitation).not.toHaveBeenCalled()

      // The in-flight PUT settles while the dialog is open: dialog closes and accept proceeds.
      await act(async () => {
        scratch.writes[0]?.control.resolve(
          written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
        )
        await flushMicrotasks()
      })

      await waitFor(() => {
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      })
      expect(authClient.redeemInvitation).toHaveBeenCalledTimes(1)
      expect(
        vi.mocked(authClient.redeemInvitation).mock.calls[0]?.[0]?.beforeLeave,
      ).toBeUndefined()
      expect(scratch.discards).toHaveLength(0)
    })
  })
})

describe("an invitation that can't be previewed (STY-112 S3, Design 2B, D11)", () => {
  it("says the link can't be used for any token but a valid pending one's", async () => {
    await renderInvitation({ lookup: new AppError("not-found") })

    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "This invitation link can't be used",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByText(
        "The link may have expired, been cancelled or already been used. Ask whoever sent you the link to send a new one.",
      ),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Back to sign in" }),
    ).toHaveAttribute("href", "/sign-in")
  })

  it("says the link can't be used when its provider isn't enabled", async () => {
    await renderInvitation({ lookup: { ...INVITATION, provider: "entra" } })

    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "This invitation link can't be used",
      }),
    ).toBeInTheDocument()
  })

  it("offers Try again when the invitation couldn't be checked, asking for it and the providers again", async () => {
    const { authClient, user } = await renderInvitation({
      lookup: new AppError("unknown", { retryable: false }),
    })
    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "Couldn't check your invitation",
      }),
    ).toBeInTheDocument()
    vi.mocked(authClient.lookupInvitation).mockResolvedValue(INVITATION)

    await user.click(main().getByRole("button", { name: "Try again" }))

    expect(authClient.refreshProviders).toHaveBeenCalledTimes(1)
    expect(await findPreview()).toBeInTheDocument()
    const [token, options] =
      vi.mocked(authClient.lookupInvitation).mock.lastCall ?? []
    expect(token).toBe(TOKEN)
    expect(options?.signal).toBeInstanceOf(AbortSignal)
  })

  it("keeps Try again, busy and focused, until the invitation answers", async () => {
    const { authClient, user } = await renderInvitation({
      lookup: new AppError("unknown", { retryable: false }),
    })
    const tryAgain = await main().findByRole("button", { name: "Try again" })
    vi.mocked(authClient.lookupInvitation).mockReturnValue(
      new Promise(() => undefined),
    )

    await user.click(tryAgain)

    await waitFor(() => {
      expect(authClient.refreshProviders).toHaveBeenCalledTimes(1)
    })
    const stillThere = main().getByRole("button", { name: "Try again" })
    expect(stillThere).toHaveAttribute("aria-busy", "true")
    expect(stillThere).toHaveFocus()
    expect(main().queryByText("Checking your invitation…")).toBeNull()
  })

  it("keeps Try again, busy and focused, while an invitation already read is checked again", async () => {
    const { authClient, user } = await renderInvitation({
      providers: { status: "unavailable" },
    })
    const tryAgain = await main().findByRole("button", { name: "Try again" })
    await waitFor(() => {
      expect(authClient.lookupInvitation).toHaveBeenCalledTimes(1)
    })
    vi.mocked(authClient.lookupInvitation).mockReturnValue(
      new Promise(() => undefined),
    )
    vi.mocked(authClient.refreshProviders).mockImplementation(() => {
      authClient.setProviders({
        status: "loaded",
        providers: [GOOGLE_PROVIDER],
      })
      return Promise.resolve()
    })

    await user.click(tryAgain)

    expect(authClient.lookupInvitation).toHaveBeenCalledTimes(2)
    const stillThere = main().getByRole("button", { name: "Try again" })
    expect(stillThere).toHaveAttribute("aria-busy", "true")
    expect(stillThere).toHaveFocus()
    expect(main().queryByRole("button", { name: /^Accept/ })).toBeNull()
  })

  it("offers Try again when the providers couldn't be read", async () => {
    await renderInvitation({ providers: { status: "unavailable" } })

    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "Couldn't check your invitation",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Back to sign in" }),
    ).toBeInTheDocument()
  })

  it("asks to open the link again with no token in memory, as after a refresh (D11)", async () => {
    await renderWithProviders({
      authMode: "api",
      path: "/invitations/accept",
    })

    expect(
      main().getByRole("heading", {
        level: 1,
        name: "Open your invitation link again",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Back to sign in" }),
    ).toBeInTheDocument()
  })

  it("offers someone signed in their roadmaps, not sign-in, with no token in memory (D16)", async () => {
    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(),
      path: "/invitations/accept",
    })

    expect(
      main().getByRole("link", { name: "Back to roadmaps" }),
    ).toBeInTheDocument()
    expect(
      main().queryByRole("link", { name: "Back to sign in" }),
    ).not.toBeInTheDocument()
  })
})

describe("the invitation's token, in memory alone (STY-112 D15)", () => {
  it("looks a second link up afresh, keying neither lookup by its token", async () => {
    const { authClient, queryClient, tokens } = await renderInvitation({
      providers: { status: "loaded", providers: [MOCK_PROVIDER] },
      lookup: { ...INVITATION, provider: "local_mock" },
    })
    await findPreview()

    act(() => {
      tokens.hold("second-token")
    })

    await waitFor(() => {
      expect(authClient.lookupInvitation).toHaveBeenLastCalledWith(
        "second-token",
        expect.anything(),
      )
    })
    const keys = JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey),
    )
    expect(keys).not.toContain(TOKEN)
    expect(keys).not.toContain("second-token")
  })

  it("keeps a second link when accepting the first finds it unusable only afterwards", async () => {
    const { authClient, tokens, user } = await renderInvitation()
    await findPreview()
    const redeeming = holdRedeeming(authClient)
    await user.click(main().getByRole("button", { name: /^Accept/ }))

    act(() => {
      tokens.hold("second-token")
    })
    redeeming.answer("unavailable")

    expect(redeeming.request()?.signal?.aborted).toBe(true)
    expect(tokens.read()).toBe("second-token")
    expect(await findPreview()).toBeInTheDocument()
  })
})
