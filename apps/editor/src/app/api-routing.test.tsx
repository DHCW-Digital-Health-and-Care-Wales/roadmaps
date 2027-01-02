import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import {
  createControlledScratchRepository,
  hydrateControllerAbsent,
  syncRoadmapEdit,
} from "@/features/roadmaps/editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { renderWithProviders } from "@/test/render-with-providers"

import { QueryClient } from "@tanstack/react-query"
import { createHashHistory } from "@tanstack/react-router"

import { createInvitationTokenStore } from "@/features/auth/invitation-token"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { createAppHeldState } from "@/features/roadmaps/editing/held-state"
import { createKeptSearch } from "@/features/search/kept-search"
import { DESKTOP_WIDTH } from "@/lib/use-media-query"
import { matchMediaQueries } from "@/test/media-query"

import { createAppRouter } from "./router"

const connected = apiConnected()
const noTenant = apiConnected(createTestApiSession({ memberships: [] }))
const roadmap = createTestRoadmap("producta", "Product A")

function main() {
  return within(screen.getByRole("main"))
}

async function renderApi(path: string, authState: AuthState = connected) {
  const rendered = await renderWithProviders({
    authMode: "api",
    authState,
    path,
    // Listed, so a read keeps the changes a test makes to it.
    roadmaps: [roadmap],
  })
  const location = () => rendered.router.state.location
  return { ...rendered, location }
}

describe("API mode's routes (STY-109 D12, D15)", () => {
  it.each([
    ["/account", "/account"],
    ["/sign-in", "/sign-in"],
    ["/auth/callback", "/auth/callback"],
    ["/auth/signed-in", "/auth/signed-in"],
    ["/dhcw", "/$tenantSlug/"],
    ["/dhcw/families", "/$tenantSlug/families"],
    ["/dhcw/members/", "/$tenantSlug/members"],
    [
      "/dhcw/members/6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40",
      "/$tenantSlug/members_/$personId",
    ],
    ["/dhcw/search", "/$tenantSlug/search"],
    [
      "/dhcw/roadmaps/producta/items/019b0000-0000-7000-8000-000000002001",
      "/$tenantSlug/roadmaps/$roadmapId_/items/$itemId",
    ],
    [
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001001",
      "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId",
    ],
    [
      "/dhcw/roadmaps/producta/compare/019b0000-0000-7000-8000-000000001002/019b0000-0000-7000-8000-000000001001",
      "/$tenantSlug/roadmaps/$roadmapId_/compare/$snapshotId/$otherSnapshotId",
    ],
    [
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001002/compare/019b0000-0000-7000-8000-000000001001",
      "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId_/compare/$otherSnapshotId",
    ],
    ["/invitations/accept", "/invitations/accept"],
  ])(
    "matches %s to %s: a page of its own beats a tenant (D15)",
    (path, routeId) => {
      const router = createAppRouter({
        auth: createFakeAuthClient(connected, { mode: "api" }),
        heldState: createAppHeldState(new QueryClient()),
        keptSearch: createKeptSearch(),
        invitationToken: createInvitationTokenStore(),
      })
      expect(router.matchRoutes(path).at(-1)?.routeId).toBe(routeId)
    },
  )

  it.each([
    "/families",
    "/roadmaps/producta",
    "/other/",
    "/other/families",
    "/other/members/6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40",
    "/dhcw/members/%E0%A4%A",
  ])(
    "has no page at %s: Sheets mode's flat routes, or a tenant never held (D12, D14)",
    async (path) => {
      await renderApi(path)

      expect(
        main().getByRole("heading", { level: 1, name: "Page not found" }),
      ).toBeInTheDocument()
    },
  )

  it.each([
    "/sign-in",
    "/auth/callback",
    "/auth/signed-in",
    "/account",
    "/dhcw/",
    "/dhcw/search?q=letters",
    "/dhcw/members/6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40",
    "/dhcw/roadmaps/producta/items/019b0000-0000-7000-8000-000000002001",
  ])("has no page at %s in Sheets mode (D12)", async (path) => {
    await renderWithProviders({ path })

    expect(
      main().getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument()
  })

  it("sends / to sign-in when signed out, and to the person's first tenant when signed in (D12)", async () => {
    const signedOut = await renderApi("/", { status: "ready" })
    expect(signedOut.location().pathname).toBe("/sign-in")
    signedOut.unmount()

    const signedIn = await renderApi("/")
    expect(signedIn.location().pathname).toBe("/dhcw")
  })

  it("shows No organisation access at / to a person with no tenant, in the header-only shell (D4)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    await renderApi("/", noTenant)

    expect(
      main().getByRole("heading", { level: 1, name: "No organisation access" }),
    ).toBeInTheDocument()
    expect(main().getByText("Signed in as Alex Lead")).toBeInTheDocument()
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument()
  })

  it("keeps an expired session's tenant page in place, in its workspace (ADR-018 Option 15)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { authClient, location } = await renderApi("/dhcw/families")

    act(() => {
      authClient.reportUnauthenticated()
    })

    await waitFor(() => {
      expect(authClient.getSnapshot().status).toBe("expired")
    })
    expect(location().pathname).toBe("/dhcw/families")
    expect(
      screen.getByRole("navigation", { name: "Roadmaps" }),
    ).toBeInTheDocument()
  })
})

describe("API mode, once the session has ended (STY-109 D12)", () => {
  it.each([
    [
      "/dhcw/families",
      "Sign in again to view the families, categories and organisations.",
    ],
    ["/dhcw/roadmaps/producta", "Sign in again to view this roadmap."],
  ])(
    "asks at %s to sign in again in a new tab, with no Google",
    async (path, prompt) => {
      await renderApi(path, {
        status: "expired",
        session: createTestApiSession(),
      })

      expect(main().getByText(prompt)).toBeInTheDocument()
      expect(
        main().getByRole("link", { name: /^Sign in again/ }),
      ).toBeInTheDocument()
      expect(main().queryByText(/Google/)).not.toBeInTheDocument()
    },
  )
})

describe("API mode's sign-in round trip (STY-109 D7, D11, D14, D16)", () => {
  it.each<[string, AuthState]>([
    ["signed out", { status: "ready" }],
    [
      "after a sign-in that failed",
      { status: "error", error: "sign-in-failed" },
    ],
  ])(
    "sends a deep link %s to sign-in, with its pathname alone to return to (D14)",
    async (_name, authState) => {
      const { location } = await renderApi(
        "/dhcw/families?token=secret",
        authState,
      )

      expect(location().pathname).toBe("/sign-in")
      expect(location().search).toEqual({ returnTo: "/dhcw/families" })
    },
  )

  it("signs in with the validated return path (D14)", async () => {
    const { authClient } = await renderApi(
      "/sign-in?returnTo=%2Fdhcw%2Ffamilies%3Ftoken%3Dx",
      { status: "ready" },
    )

    main().getByRole("button", { name: "Sign in with Google" }).click()

    expect(authClient.mode === "api" && authClient.signIn).toHaveBeenCalledWith(
      "google",
      "/dhcw/families",
    )
  })

  it.each([
    ["a page of the workspace", "%2Fdhcw%2Ffamilies", "/dhcw/families"],
    ["no return path", "", "/dhcw"],
    [
      "an absolute address",
      encodeURIComponent("https://evil.example/"),
      "/dhcw",
    ],
    [
      "a protocol-relative address",
      encodeURIComponent("//evil.example/"),
      "/dhcw",
    ],
    ["a backslash", encodeURIComponent("/\\evil.example/"), "/dhcw"],
    ["a script", encodeURIComponent("javascript:alert(1)"), "/dhcw"],
  ])(
    "lands a signed-in callback with %s where it may go (D7)",
    async (_name, returnTo, pathname) => {
      const { location } = await renderApi(
        returnTo === ""
          ? "/auth/callback"
          : `/auth/callback?returnTo=${returnTo}`,
      )

      expect(location().pathname).toBe(pathname)
    },
  )

  it("sends a callback that finds nobody signed in to sign-in, as failed (D16)", async () => {
    const { location } = await renderApi("/auth/callback", { status: "ready" })

    expect(location().pathname).toBe("/sign-in")
    expect(location().search).toEqual({ error: "sign_in_failed" })
  })

  it("keeps a callback whose check couldn't answer, under Try again, its returnTo kept (D16)", async () => {
    const { location } = await renderApi(
      "/auth/callback?returnTo=%2Fdhcw%2Ffamilies",
      { status: "error", error: "session-check-failed" },
    )

    expect(location().search).toEqual({ returnTo: "/dhcw/families" })
    expect(
      main().getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument()
  })

  it.each([
    ["no error", "/sign-in", "/dhcw"],
    ["a return path", "/sign-in?returnTo=%2Faccount", "/account"],
  ])(
    "sends a signed-in visit to sign-in with %s on (D11)",
    async (_name, path, pathname) => {
      const { location } = await renderApi(path)

      expect(location().pathname).toBe(pathname)
    },
  )

  it("keeps a signed-in visit to sign-in that a new tab opened to sign in again (D11)", async () => {
    const { location } = await renderApi(
      "/sign-in?returnTo=%2Fauth%2Fsigned-in",
    )

    expect(location().pathname).toBe("/sign-in")
    expect(
      main().getByRole("heading", {
        level: 1,
        name: "Sign in to Roadmap Editor",
      }),
    ).toBeInTheDocument()
  })

  it("keeps a signed-in visit to a refusal, with a way back to the roadmaps (D11)", async () => {
    await renderApi("/sign-in?error=not_invited")

    expect(
      main().getByRole("link", { name: "Back to roadmaps" }),
    ).toBeInTheDocument()
  })

  it("says a new tab is signed in, and sends a signed-out one to sign-in (D11)", async () => {
    const signedIn = await renderApi("/auth/signed-in")
    expect(
      main().getByRole("heading", { level: 1, name: "You're signed in" }),
    ).toBeInTheDocument()
    signedIn.unmount()

    const signedOut = await renderApi("/auth/signed-in", { status: "ready" })
    expect(signedOut.location().pathname).toBe("/sign-in")
  })
})

describe("API mode's frames (STY-109 D4)", () => {
  it("moves focus to the new page when it opens in the other frame", async () => {
    const user = userEvent.setup()
    const { location } = await renderApi("/auth/signed-in")

    await user.click(main().getByRole("link", { name: "Go to your roadmaps" }))

    await waitFor(() => {
      expect(location().pathname).toBe("/dhcw")
    })
    expect(screen.getByRole("main")).toHaveFocus()
  })
})

describe("API mode after a sign-in that failed to start (STY-109 D12)", () => {
  it.each(["/", "/auth/signed-in", "/account", "/dhcw/"])(
    "sends %s to sign-in",
    async (path) => {
      const { location } = await renderApi(path, {
        status: "error",
        error: "sign-in-failed",
      })

      expect(location().pathname).toBe("/sign-in")
    },
  )

  it("shows a refusal code that is no string as the failed notice (D13)", async () => {
    await renderApi("/sign-in?error=1", { status: "ready" })

    expect(main().getByRole("alert")).toHaveTextContent("Couldn't sign you in")
  })
})

describe("API mode, when the session moves the tab (STY-109 D10, D14, D17)", () => {
  it("leaves a tenant the person no longer holds, letting go of its changes, and says so in red (D14, D17)", async () => {
    const { authClient, heldState, location } =
      await renderApi("/dhcw/families")
    act(() => {
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
        )
    })

    act(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({
            memberships: [],
            idleExpiresAt: Date.now() + 3_600_000,
          }),
        ),
      )
    })

    await waitFor(() => {
      expect(location().pathname).toBe("/")
    })
    expect(heldState.pendingChanges.changedRoadmapCount()).toBe(0)
    const alert = main().getByRole("alert")
    expect(alert).toHaveTextContent(
      "You're no longer a member of that organisation",
    )
    expect(alert).toHaveTextContent(
      "Your private edits to its roadmaps were permanently deleted.",
    )
    expect(alert).toHaveAttribute("data-variant", "destructive")
  })

  it("lets go of a removed tenant's changes alone, keeping another tenant's (STY-129 S3)", async () => {
    const [dhcw] = createTestApiSession().memberships
    if (!dhcw) throw new Error("No DHCW membership")
    const cwmAur = { ...dhcw, tenantSlug: "cwm-aur" }
    const { authClient, heldState, location } = await renderApi(
      "/cwm-aur/families",
      apiConnected(createTestApiSession({ memberships: [dhcw, cwmAur] })),
    )
    act(() => {
      for (const tenantSlug of ["dhcw", "cwm-aur"]) {
        heldState.pendingChanges
          .storeFor(tenantSlug)
          .update("producta", () =>
            editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
          )
      }
    })

    act(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({
            memberships: [dhcw],
            idleExpiresAt: Date.now() + 3_600_000,
          }),
        ),
      )
    })

    await waitFor(() => {
      expect(location().pathname).not.toBe("/cwm-aur/families")
    })
    expect(
      heldState.pendingChanges.storeFor("cwm-aur").getSnapshot().changes.size,
    ).toBe(0)
    expect(
      heldState.pendingChanges.storeFor("dhcw").getSnapshot().changes.size,
    ).toBe(1)
    expect([...heldState.getSnapshot().tenants]).toEqual(["dhcw"])
  })

  it("keeps a tenant's changes when another tenant's list lacks the roadmap (STY-129 S3)", async () => {
    const [dhcw] = createTestApiSession().memberships
    if (!dhcw) throw new Error("No DHCW membership")
    const repositories = {
      dhcw: createInMemoryRoadmapRepository([]),
      "cwm-aur": createInMemoryRoadmapRepository([roadmap]),
    }
    const listed = vi.spyOn(repositories.dhcw, "listRoadmaps")
    const rendered = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(
        createTestApiSession({
          memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
        }),
      ),
      path: "/dhcw/",
      repositoryFor: (tenantSlug) =>
        tenantSlug === "dhcw" || tenantSlug === "cwm-aur"
          ? repositories[tenantSlug]
          : null,
    })
    const cwmAur = rendered.heldState.pendingChanges.storeFor("cwm-aur")
    act(() => {
      cwmAur.update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
      )
    })

    await act(() => rendered.queryClient.refetchQueries())

    expect(listed).toHaveBeenCalled()
    expect(cwmAur.getSnapshot().changes.size).toBe(1)
    expect(cwmAur.getSnapshot().removed.size).toBe(0)
  })

  it("signs out to sign-in, coming back to the page it left (D10, D14)", async () => {
    const { authClient, location } = await renderApi("/dhcw/families")

    act(() => {
      authClient.disconnect()
    })

    await waitFor(() => {
      expect(location().pathname).toBe("/sign-in")
    })
    expect(location().search).toEqual({ returnTo: "/dhcw/families" })
  })

  it.each([
    [
      false,
      "warning",
      "Someone else signed in to the editor in this browser, so this tab signed you out.",
    ],
    [
      true,
      "destructive",
      "Unsynced edits in this tab were discarded and this tab signed out, while edits saved privately stay safe. Sign in with your account to carry on.",
    ],
  ])(
    "says another person signed in, in red only when changes went (changes held: %s, D17)",
    async (changed, variant, text) => {
      const { authClient, heldState, location } =
        await renderApi("/dhcw/families")
      if (changed) {
        act(() => {
          heldState.pendingChanges
            .storeFor("dhcw")
            .update("producta", () =>
              editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
            )
        })
      }

      act(() => {
        authClient.setState({ status: "ready", lastError: "person-mismatch" })
        heldState.discard("person-mismatch")
      })

      await waitFor(() => {
        expect(location().pathname).toBe("/sign-in")
      })
      const alert = main().getByRole("alert")
      expect(alert).toHaveTextContent(text)
      expect(alert).toHaveAttribute("data-variant", variant)
    },
  )

  it("reports lost private edits in red on tenant-removed when an unopened roadmap has cached hasScratch (STY-198 S2, D2–D3)", async () => {
    const roadmapWithScratch = createTestRoadmap("productb", "Product B", {
      canEdit: true,
      hasScratch: true,
    })
    const { authClient, heldState, router } = await renderWithProviders({
      authMode: "api",
      authState: connected,
      path: "/dhcw/",
      roadmaps: [roadmapWithScratch],
    })
    // Wait for the roadmap list query to populate the tenant's cache (never opening productb).
    await main().findByRole("link", { name: "Product B" })
    expect(heldState.pendingChanges.changedRoadmapCount()).toBe(0)

    act(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({
            memberships: [],
            idleExpiresAt: Date.now() + 3_600_000,
          }),
        ),
      )
    })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/")
    })
    const alert = main().getByRole("alert")
    expect(alert).toHaveAttribute("data-variant", "destructive")
    expect(alert).toHaveTextContent(
      "You're no longer a member of that organisation",
    )
  })

  it("does not let an earlier clean controller hide a fresher cached hasScratch from another tab on tenant-removed (STY-198 S2)", async () => {
    const cleanRoadmap = createTestRoadmap("producta", "Product A", {
      canEdit: true,
      hasScratch: false,
    })
    const scratch = createControlledScratchRepository()
    const { authClient, heldState, queryClient, router } =
      await renderWithProviders({
        authMode: "api",
        authState: connected,
        path: "/dhcw/",
        roadmaps: [cleanRoadmap],
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw" ? scratch.repository : null,
      })
    await main().findByRole("link", { name: "Product A" })

    // Open clean roadmap in this tab so its controller records synced with no version.
    const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
    await act(async () => {
      await hydrateControllerAbsent(controller, scratch, cleanRoadmap, [])
    })

    // Another tab creates private edits and this tab refreshes the roadmap list.
    act(() => {
      queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
        { ...cleanRoadmap, hasScratch: true },
      ])
    })

    act(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({
            memberships: [],
            idleExpiresAt: Date.now() + 3_600_000,
          }),
        ),
      )
    })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/")
    })
    const alert = main().getByRole("alert")
    expect(alert).toHaveAttribute("data-variant", "destructive")
    expect(alert).toHaveTextContent(
      "Your private edits to its roadmaps were permanently deleted.",
    )
  })

  it("keeps person-mismatch as a warning when all private edits in this tab were already synced (STY-198 S2)", async () => {
    const editable = createTestRoadmap("producta", "Product A", {
      canEdit: true,
    })
    const items = [
      createTestRoadmapItem("Online booking", {
        id: "0190f1c2-0000-7000-8000-0000000000a1",
      }),
    ]
    const scratch = createControlledScratchRepository()
    const { authClient, heldState, router } = await renderWithProviders({
      authMode: "api",
      authState: connected,
      path: "/dhcw/families",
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
        () => editRoadmap(NO_CHANGES, editable, { title: "Synced Product A" }),
        { items },
      )
    })

    act(() => {
      authClient.setState({ status: "ready", lastError: "person-mismatch" })
      heldState.discard("person-mismatch")
    })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/sign-in")
    })
    const alert = main().getByRole("alert")
    expect(alert).toHaveAttribute("data-variant", "warning")
    expect(scratch.discards).toHaveLength(0)
  })
})

describe("API mode's invitation page (STY-112 D5, D15, D16)", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/")
  })

  it("takes the token out of the address on an in-app hash change, before the session check answers", async () => {
    const invitationToken = createInvitationTokenStore()
    // A page whose guard waits on nothing, so the first load settles while initializing.
    window.history.replaceState(null, "", "/#/families")
    const { router, authClient } = await renderWithProviders({
      authMode: "api",
      authState: { status: "initializing" },
      history: createHashHistory(),
      invitationToken,
    })

    act(() => {
      window.location.hash = "#/invitations/accept?token=secret-token"
    })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/invitations/accept")
    })
    expect(authClient.getSnapshot().status).toBe("initializing")
    expect(window.location.href).not.toContain("secret-token")
    expect(window.location.hash).toBe("#/invitations/accept")
    expect(router.state.location.href).not.toContain("token")
    expect(JSON.stringify(window.history.state)).not.toContain("secret-token")
    expect(invitationToken.read()).toBe("secret-token")
  })

  it.each([
    "/invitations/%61ccept",
    "/Invitations/Accept",
    "/invitations/accept//",
  ])(
    "takes the token out of any spelling the router routes to the page: %s",
    async (spelling) => {
      const invitationToken = createInvitationTokenStore()
      window.history.replaceState(null, "", "/#/families")
      const { router } = await renderWithProviders({
        authMode: "api",
        authState: connected,
        history: createHashHistory(),
        invitationToken,
      })

      act(() => {
        window.location.hash = `#${spelling}?token=secret-token`
      })

      await waitFor(() => {
        expect(invitationToken.read()).toBe("secret-token")
      })
      expect(window.location.href).not.toContain("secret-token")
      expect(router.state.location.href).not.toContain("token")
    },
  )

  it("lets go of the token once the tab leaves the page", async () => {
    const invitationToken = createInvitationTokenStore()
    invitationToken.hold("held-token")
    const rendered = await renderWithProviders({
      authMode: "api",
      authState: connected,
      path: "/invitations/accept",
      invitationToken,
    })

    await act(() => rendered.router.navigate({ to: "/account" }))

    expect(invitationToken.getSnapshot().status).toBe("absent")
    expect(invitationToken.read()).toBeNull()
  })

  it("is no page in Sheets mode, and holds no token there (D16)", async () => {
    const invitationToken = createInvitationTokenStore()
    const { router } = await renderWithProviders({
      path: "/invitations/accept?token=sheets-token",
      invitationToken,
    })

    expect(
      main().getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument()
    expect(router.state.location.href).not.toContain("token")
    expect(invitationToken.read()).toBeNull()
  })

  it.each([
    [
      "a person's link (STY-327 S2)",
      "/dhcw/members/6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40",
    ],
    [
      "an item's link (STY-315 S2)",
      "/dhcw/roadmaps/producta/items/019b0000-0000-7000-8000-000000002001",
    ],
    [
      "a snapshot link (STY-188 D5, STY-229 S8)",
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001001",
    ],
    [
      "a comparison link, both its versions kept (STY-278 S7)",
      "/dhcw/roadmaps/producta/compare/019b0000-0000-7000-8000-000000001002/019b0000-0000-7000-8000-000000001001",
    ],
  ])(
    "redirects a signed-out visitor on %s to sign-in with returnTo preserving the path and stripping query params",
    async (_, savedPath) => {
      const { location } = await renderApi(`${savedPath}?from=meeting`, {
        status: "ready",
      })

      expect(location().pathname).toBe("/sign-in")
      expect(location().search).toEqual({ returnTo: savedPath })
    },
  )
})
