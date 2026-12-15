import { screen, waitFor, within } from "@testing-library/svelte"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { flushSync } from "svelte"
import { afterEach, describe, expect, it, vi } from "vitest"

import { goto, refreshAll } from "$app/navigation"
import { resolve } from "$app/paths"
import { parseConfig } from "@/app/config"
import { clearAppRuntime, initBrowserRuntime } from "@/app/runtime"
import {
  apiConnected,
  createTestApiSession,
  MOCK_PROVIDER,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createInvitationTokenStore } from "@/features/auth/invitation-token"
import InvitationAcceptPage from "@/features/auth/pages/invitation-accept-page.svelte"
import SignInPage from "@/features/auth/pages/sign-in-page.svelte"
import SignedInPage from "@/features/auth/pages/signed-in-page.svelte"
import SigningInPage from "@/features/auth/pages/signing-in-page.svelte"
import HomePage from "@/features/home/pages/home-page.svelte"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import FamiliesPage from "@/features/roadmaps/pages/families-page.svelte"
import RoadmapDetailPage from "@/features/roadmaps/pages/roadmap-detail-page.svelte"
import RoadmapsPage from "@/features/roadmaps/pages/roadmaps-page.svelte"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { createTestMeResponse } from "@/infrastructure/roadmaps-api/testing/me-response"
import { DESKTOP_WIDTH } from "@/lib/media-queries"
import { matchMediaQueries } from "@/test/media-query"
import { server } from "@/test/msw-server"
import { renderWithProviders } from "@/test/render-with-providers"

const connected = apiConnected()
const noTenant = apiConnected(createTestApiSession({ memberships: [] }))
const roadmap = createTestRoadmap("producta", "Product A")

function main() {
  return within(screen.getByRole("main"))
}

describe("API mode's shells and startup pending states (STY-109 D4, D16)", () => {
  it("shows No organisation access at / to a person with no tenant, in the header-only shell (D4)", () => {
    matchMediaQueries(DESKTOP_WIDTH)
    renderWithProviders(HomePage, {
      authMode: "api",
      authState: noTenant,
      url: "/",
      routeId: "/",
    })

    expect(
      main().getByRole("heading", { level: 1, name: "No organisation access" }),
    ).toBeInTheDocument()
    expect(main().getByText("Signed in as Alex Lead")).toBeInTheDocument()
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument()
  })

  it("keeps an expired session's tenant page in its workspace and asks SvelteKit to re-run guards (ADR-018 Option 15)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { authClient } = renderWithProviders(FamiliesPage, {
      authMode: "api",
      authState: connected,
      url: "/dhcw/families",
      routeId: "/[tenantSlug]/families",
      params: { tenantSlug: "dhcw" },
      roadmaps: [roadmap],
    })

    flushSync(() => {
      authClient.reportUnauthenticated()
    })

    await waitFor(() => {
      expect(authClient.getSnapshot().status).toBe("expired")
    })
    expect(refreshAll).toHaveBeenCalled()
    expect(
      screen.getByRole("navigation", { name: "Roadmaps" }),
    ).toBeInTheDocument()
  })

  it("shows the startup pending shell while initializing and calls refreshAll() once auth answers (D16)", async () => {
    const { authClient } = renderWithProviders(FamiliesPage, {
      authMode: "api",
      authState: { status: "initializing" },
      url: "/dhcw/families",
      routeId: "/[tenantSlug]/families",
      params: { tenantSlug: "dhcw" },
    })
    expect(main().getByRole("status")).toHaveTextContent("Loading…")

    flushSync(() => {
      authClient.setState({ status: "ready" })
    })

    await waitFor(() => {
      expect(refreshAll).toHaveBeenCalledOnce()
    })
  })

  it("shows Signing you in… on /auth/callback while the startup session check answers (D16)", async () => {
    const { authClient } = renderWithProviders(SigningInPage, {
      authMode: "api",
      authState: { status: "initializing" },
      url: "/auth/callback?returnTo=%2Fdhcw%2Ffamilies",
      routeId: "/(gate)/auth/callback",
      data: { shell: "gate" },
    })
    expect(main().getByRole("status")).toHaveTextContent("Signing you in…")

    flushSync(() => {
      authClient.setState(connected)
    })

    await waitFor(() => {
      expect(refreshAll).toHaveBeenCalledOnce()
    })
  })

  it("shows Try again when /auth/callback's session check couldn't answer (D16)", () => {
    renderWithProviders(SigningInPage, {
      authMode: "api",
      authState: { status: "error", error: "session-check-failed" },
      url: "/auth/callback?returnTo=%2Fdhcw%2Ffamilies",
      routeId: "/(gate)/auth/callback",
      data: { shell: "gate" },
    })

    expect(
      main().getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument()
  })
})

describe("API mode, once the session has ended (STY-109 D12)", () => {
  it("asks on FamiliesPage to sign in again in a new tab, with no Google", () => {
    renderWithProviders(FamiliesPage, {
      authMode: "api",
      authState: { status: "expired", session: createTestApiSession() },
      url: "/dhcw/families",
      routeId: "/[tenantSlug]/families",
      params: { tenantSlug: "dhcw" },
    })

    expect(
      main().getByText(
        "Sign in again to view the families, categories and organisations.",
      ),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: /^Sign in again/ }),
    ).toBeInTheDocument()
    expect(main().queryByText(/Google/)).not.toBeInTheDocument()
  })

  it("asks on RoadmapDetailPage to sign in again in a new tab, with no Google", () => {
    renderWithProviders(RoadmapDetailPage, {
      authMode: "api",
      authState: { status: "expired", session: createTestApiSession() },
      url: "/dhcw/roadmaps/producta",
      routeId: "/[tenantSlug]/roadmaps/[roadmapId]",
      params: { tenantSlug: "dhcw", roadmapId: "producta" },
    })

    expect(
      main().getByText("Sign in again to view this roadmap."),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: /^Sign in again/ }),
    ).toBeInTheDocument()
    expect(main().queryByText(/Google/)).not.toBeInTheDocument()
  })
})

describe("API mode's frames and sign-in pages (STY-109 D4, D11, D13)", () => {
  it("moves focus to the new page when switching from the gate frame to the workspace frame", async () => {
    const { visit } = renderWithProviders(SignedInPage, {
      authMode: "api",
      authState: connected,
      url: "/auth/signed-in",
      routeId: "/(gate)/auth/signed-in",
      data: { shell: "gate" },
      roadmaps: [roadmap],
    })

    expect(
      main().getByRole("heading", { level: 1, name: "You're signed in" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Go to your roadmaps" }),
    ).toHaveAttribute("href", "#/")

    await visit(RoadmapsPage, {
      url: "/dhcw/",
      routeId: "/[tenantSlug]",
      params: { tenantSlug: "dhcw" },
    })
    expect(screen.getByRole("main")).toHaveFocus()
  })

  it("shows a refusal code that is not a known key (e.g. ?error=1) as the failed notice (D13)", () => {
    renderWithProviders(SignInPage, {
      authMode: "api",
      authState: { status: "ready" },
      url: "/sign-in?error=1",
      routeId: "/(gate)/sign-in",
      data: { shell: "gate" },
    })

    expect(main().getByRole("alert")).toHaveTextContent("Couldn't sign you in")
  })
})

describe("API mode, when the session moves the tab (STY-109 D10, D14, D17)", () => {
  it("renders a destructive red alert when a removed tenant's changes are discarded (D14, D17)", async () => {
    const { authClient, heldState, visit } = renderWithProviders(FamiliesPage, {
      authMode: "api",
      authState: connected,
      url: "/dhcw/families",
      routeId: "/[tenantSlug]/families",
      params: { tenantSlug: "dhcw" },
      roadmaps: [roadmap],
    })
    flushSync(() => {
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
        )
    })

    flushSync(() => {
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
      expect(refreshAll).toHaveBeenCalled()
    })
    flushSync(() => {
      heldState.discard("tenant-removed", "dhcw")
    })
    await visit(HomePage, { url: "/", routeId: "/" })

    expect(heldState.pendingChanges.changedRoadmapCount()).toBe(0)
    const alert = main().getByRole("alert")
    expect(alert).toHaveTextContent(
      "You're no longer a member of that organisation",
    )
    expect(alert).toHaveTextContent("Your changes in this tab were discarded.")
    expect(alert).toHaveAttribute("data-variant", "destructive")
  })

  it("keeps a tenant's changes when another tenant's list lacks the roadmap (STY-129 S3)", async () => {
    const [dhcw] = createTestApiSession().memberships
    if (!dhcw) throw new Error("No DHCW membership")
    const repositories = {
      dhcw: createInMemoryRoadmapRepository([]),
      "cwm-aur": createInMemoryRoadmapRepository([roadmap]),
    }
    const listed = vi.spyOn(repositories.dhcw, "listRoadmaps")
    const rendered = renderWithProviders(RoadmapsPage, {
      authMode: "api",
      authState: apiConnected(
        createTestApiSession({
          memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
        }),
      ),
      url: "/dhcw/",
      routeId: "/[tenantSlug]",
      params: { tenantSlug: "dhcw" },
      repositoryFor: (tenantSlug) =>
        tenantSlug === "dhcw" || tenantSlug === "cwm-aur"
          ? repositories[tenantSlug]
          : null,
    })
    const cwmAur = rendered.heldState.pendingChanges.storeFor("cwm-aur")
    flushSync(() => {
      cwmAur.update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
      )
    })

    await rendered.queryClient.refetchQueries()

    expect(listed).toHaveBeenCalled()
    expect(cwmAur.getSnapshot().changes.size).toBe(1)
    expect(cwmAur.getSnapshot().removed.size).toBe(0)
  })

  it("triggers refreshAll() when the person signs out (D10, D14)", async () => {
    const { authClient } = renderWithProviders(FamiliesPage, {
      authMode: "api",
      authState: connected,
      url: "/dhcw/families",
      routeId: "/[tenantSlug]/families",
      params: { tenantSlug: "dhcw" },
    })

    flushSync(() => {
      authClient.disconnect()
    })

    await waitFor(() => {
      expect(refreshAll).toHaveBeenCalledOnce()
    })
  })

  it.each([
    [false, "warning", "Someone else signed in to the editor in this browser"],
    [true, "destructive", "Your changes in this tab were discarded"],
  ])(
    "says another person signed in, in red only when changes went (changes held: %s, D17)",
    async (changed, variant, text) => {
      const { authClient, heldState, visit } = renderWithProviders(
        FamiliesPage,
        {
          authMode: "api",
          authState: connected,
          url: "/dhcw/families",
          routeId: "/[tenantSlug]/families",
          params: { tenantSlug: "dhcw" },
          roadmaps: [roadmap],
        },
      )
      if (changed) {
        flushSync(() => {
          heldState.pendingChanges
            .storeFor("dhcw")
            .update("producta", () =>
              editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
            )
        })
      }

      flushSync(() => {
        authClient.setState({ status: "ready", lastError: "person-mismatch" })
        heldState.discard("person-mismatch")
      })

      await waitFor(() => {
        expect(refreshAll).toHaveBeenCalled()
      })
      await visit(SignInPage, {
        url: "/sign-in",
        routeId: "/(gate)/sign-in",
        data: { shell: "gate" },
      })
      const alert = main().getByRole("alert")
      expect(alert).toHaveTextContent(text)
      expect(alert).toHaveAttribute("data-variant", variant)
    },
  )
})

describe("API mode's invitation token runtime (STY-112 D5, D15, D16)", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/")
  })

  it("lets go of the token once an in-app navigation leaves the invitation page", async () => {
    const invitationToken = createInvitationTokenStore()
    invitationToken.hold("held-token")
    renderWithProviders(InvitationAcceptPage, {
      authMode: "api",
      authState: connected,
      url: "/invitations/accept",
      routeId: "/(gate)/invitations/accept",
      data: { shell: "gate" },
      props: { tokens: invitationToken },
      invitationToken,
    })

    await goto(resolve("/account"))

    expect(invitationToken.getSnapshot().status).toBe("absent")
    expect(invitationToken.read()).toBeNull()
  })

  it("strips the token in any case before the router starts, holding it in memory in API mode", () => {
    server.use(
      http.get("/api/v1/me", () => HttpResponse.json(createTestMeResponse())),
      http.get("/api/v1/auth/providers", () =>
        HttpResponse.json({ providers: [MOCK_PROVIDER] }),
      ),
    )
    window.history.replaceState(
      null,
      "",
      "/#/Invitations/Accept?token=startup-secret",
    )

    const runtime = initBrowserRuntime(parseConfig({ VITE_DATA_SOURCE: "api" }))
    try {
      expect(window.location.href).not.toContain("startup-secret")
      expect(window.location.hash).toBe("#/invitations/accept")
      expect(runtime.invitationToken.read()).toBe("startup-secret")
    } finally {
      const client: object = runtime.services.authClient
      if ("dispose" in client && typeof client.dispose === "function") {
        ;(client.dispose as () => void)()
      }
      runtime.dispose()
      clearAppRuntime(runtime)
    }
  })

  it("strips the token before the router starts without holding it in Sheets mode (D16)", () => {
    window.history.replaceState(
      null,
      "",
      "/#/invitations/accept?token=sheets-secret",
    )

    const runtime = initBrowserRuntime(
      parseConfig({
        VITE_DATA_SOURCE: "sheets",
        VITE_GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
        VITE_GOOGLE_SPREADSHEET_ID: "test-spreadsheet-id",
      }),
    )
    try {
      expect(window.location.href).not.toContain("sheets-secret")
      expect(window.location.hash).toBe("#/invitations/accept")
      expect(runtime.invitationToken.read()).toBeNull()
    } finally {
      runtime.dispose()
      clearAppRuntime(runtime)
    }
  })
})
