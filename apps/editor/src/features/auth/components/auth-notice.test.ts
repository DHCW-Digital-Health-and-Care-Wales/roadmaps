import { fireEvent, screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { afterEach, describe, expect, it, vi } from "vitest"

import { goto, refreshAll } from "$app/navigation"
import { resolve } from "$app/paths"
import type { AuthState } from "@/domain/auth/auth-client"
import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import HomePage from "@/features/home/pages/home-page.svelte"
import FamiliesPage from "@/features/roadmaps/pages/families-page.svelte"
import RoadmapsPage from "@/features/roadmaps/pages/roadmaps-page.svelte"
import {
  renderWithProviders,
  type RenderWithProvidersOptions,
} from "@/test/render-with-providers"

import SignInPage from "../pages/sign-in-page.svelte"
import {
  disconnectFromHeader,
  signOutFromHeader,
} from "../testing/account-menu"
import { CONFIRMATION_DWELL_MS } from "../use-notice-dwell.svelte.ts"

const HOUR_MS = 60 * 60 * 1000
const connected = (): Extract<AuthState, { status: "connected" }> => ({
  status: "connected",
  expiresAt: Date.now() + HOUR_MS,
})
const roadmaps = [createTestRoadmap("producta", "Product A roadmap")]

function main() {
  return within(screen.getByRole("main"))
}

/** True when `a` comes before `b` in the document. */
function precedes(a: Element, b: Element): boolean {
  return Boolean(
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING,
  )
}

function renderSheets(options: RenderWithProvidersOptions = {}) {
  return renderWithProviders(HomePage, options)
}

function renderApiSignIn(options: RenderWithProvidersOptions = {}) {
  return renderWithProviders(SignInPage, {
    authMode: "api",
    url: "/sign-in",
    routeId: "/(gate)/sign-in",
    data: { shell: "gate" },
    ...options,
  })
}

function renderApiTenant(options: RenderWithProvidersOptions = {}) {
  return renderWithProviders(RoadmapsPage, {
    authMode: "api",
    url: "/dhcw/",
    routeId: "/[tenantSlug]",
    params: { tenantSlug: "dhcw" },
    ...options,
  })
}

describe("the page notice (S1: failures stay on screen)", () => {
  it.each<[AuthState, string]>([
    [
      { status: "error", error: "access-denied" },
      "Access wasn't granted, so your roadmaps can't be loaded.",
    ],
    [
      { status: "error", error: "scope-not-granted" },
      "Access to Google Sheets is needed to load your roadmaps. Connect again and allow it.",
    ],
    [
      { status: "error", error: "unknown" },
      "Something went wrong while connecting to Google. Please try again.",
    ],
    [
      { status: "error", error: "script-load-failed" },
      "Google couldn't be reached. Check your internet connection and try again.",
    ],
    [
      { status: "ready", lastError: "popup-blocked" },
      "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
    ],
  ])(
    "announces a failed connection (%j) above the page's heading",
    (authState, text) => {
      renderSheets({ authState })

      const alert = main().getByRole("alert")
      expect(alert).toHaveTextContent(text)
      expect(precedes(alert, main().getByRole("heading", { level: 1 }))).toBe(
        true,
      )
    },
  )

  it("shows a closed popup without interrupting: the user closed it", () => {
    renderSheets({
      authState: { status: "ready", lastError: "popup-closed" },
    })

    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    expect(main().getByRole("note")).toHaveTextContent(
      "The Google window was closed before connecting finished.",
    )
  })

  it("shows a failure from the header on the page in view, over the roadmaps", async () => {
    const { authClient } = renderSheets({
      authState: connected(),
      roadmaps,
    })
    expect(
      await main().findByRole("link", { name: "Product A roadmap" }),
    ).toBeInTheDocument()

    authClient.setState({ status: "expired" })
    flushSync()
    authClient.setState({ status: "connecting" })
    flushSync()
    authClient.setState({ status: "expired", lastError: "popup-blocked" })
    flushSync()

    const notice = main()
      .getAllByRole("alert")
      .find((alert) => alert.textContent.includes("blocked the Google window"))
    expect(notice).toBeDefined()
    expect(
      main().getByRole("link", { name: "Product A roadmap" }),
    ).toBeInTheDocument()
  })

  it("is announced again when the same failure happens again", () => {
    const { authClient } = renderSheets({
      authState: { status: "ready", lastError: "popup-blocked" },
    })
    const first = main().getByRole("alert")

    // Google may report a blocked popup inside the click, so the UI never renders the
    // attempt's `connecting` state in between.
    authClient.setState({ status: "connecting" })
    authClient.setState({ status: "ready", lastError: "popup-blocked" })
    flushSync()

    const second = main().getByRole("alert")
    expect(second).toHaveTextContent(first.textContent.trim())
    expect(second).not.toBe(first)
  })

  it("stays until the next attempt", () => {
    const { authClient } = renderSheets({
      authState: { status: "error", error: "access-denied" },
    })
    expect(main().getByRole("alert")).toBeInTheDocument()

    authClient.setState({ status: "connecting" })
    flushSync()

    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })

  it("stays until dismissed, then moves focus to the page", async () => {
    const user = userEvent.setup()
    const { authClient } = renderSheets({
      authState: { status: "error", error: "access-denied" },
    })

    await user.click(main().getByRole("button", { name: "Dismiss message" }))

    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveFocus()
    })

    // The next failure is a new notice.
    authClient.setState({ status: "connecting" })
    flushSync()
    authClient.setState({ status: "error", error: "access-denied" })
    flushSync()
    expect(main().getByRole("alert")).toBeInTheDocument()
  })
})

describe("the page notice (S5: a renewal that fails)", () => {
  it("says the session continues and when to reconnect, until it expires", async () => {
    const session = connected()
    const { authClient } = renderSheets({
      authState: session,
      roadmaps,
    })
    expect(
      await main().findByRole("link", { name: "Product A roadmap" }),
    ).toBeInTheDocument()

    authClient.setState({ ...session, lastError: "popup-blocked" })
    flushSync()

    const alert = main().getByRole("alert")
    expect(alert).toHaveTextContent("Couldn't keep you connected")
    expect(alert).toHaveTextContent(
      "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
    )
    expect(alert).toHaveTextContent(
      "You'll need to reconnect when your session ends.",
    )
    expect(precedes(alert, main().getByRole("heading", { level: 1 }))).toBe(
      true,
    )
    expect(
      main().getByRole("link", { name: "Product A roadmap" }),
    ).toBeInTheDocument()

    authClient.setState({ status: "expired" })
    flushSync()

    expect(
      main().queryByText("Couldn't keep you connected"),
    ).not.toBeInTheDocument()
    expect(main().getByText("Your session has expired")).toBeInTheDocument()
  })

  it("is in Welsh (S7), and only a note when the user closed the popup", () => {
    renderSheets({
      language: "cy",
      authState: { ...connected(), lastError: "popup-closed" },
      roadmaps,
    })

    const alert = main().getByRole("note")
    expect(alert).toHaveTextContent("Doedd dim modd cadw eich cysylltiad")
    expect(alert).toHaveTextContent(
      "Caewyd ffenestr Google cyn i'r cysylltu orffen.",
    )
    expect(alert).toHaveTextContent(
      "Bydd angen i chi ailgysylltu pan ddaw eich sesiwn i ben.",
    )
    expect(
      main().getByRole("button", { name: "Cau'r neges" }),
    ).toBeInTheDocument()
  })
})

describe("the page notice (S2: confirmations)", () => {
  it("stays silent when a session is renewed", () => {
    const session = connected()
    const { authClient } = renderSheets({
      authState: session,
      roadmaps,
    })

    authClient.setState({
      ...session,
      expiresAt: session.expiresAt + HOUR_MS,
    })
    flushSync()

    expect(main().queryByRole("note")).not.toBeInTheDocument()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
  })

  it("is not repeated by an expiry, and clears on the next page", async () => {
    const user = userEvent.setup()
    const { authClient } = renderSheets({
      authState: connected(),
      roadmaps,
    })
    await disconnectFromHeader(user)
    await waitFor(() => {
      expect(main().getByRole("note")).toHaveTextContent(
        "Disconnected from Google",
      )
    })

    await goto(resolve("/roadmaps/[roadmapId]", { roadmapId: "producta" }))
    flushSync()
    expect(main().queryByRole("note")).not.toBeInTheDocument()

    // Coming back to the list does not bring it back.
    await goto(resolve("/"))
    flushSync()
    expect(main().queryByRole("note")).not.toBeInTheDocument()

    authClient.setState(connected())
    flushSync()
    authClient.setState({ status: "expired" })
    flushSync()
    expect(main().queryByRole("note")).not.toBeInTheDocument()
  })
})

describe("the page notice (S2: confirmations clear themselves)", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  /**
   * Renders a connected page, then (on fake timers) disconnects. Rendering happens on real
   * timers, as the router loads on them; events are fired directly, since user-event's
   * wrapper waits on a timer Vitest's fake timers never run.
   */
  function renderDisconnected() {
    const setup = renderSheets({
      authState: connected(),
      roadmaps,
    })
    // Only the dwell's clock: jsdom runs animation frames on a Node interval, so faking
    // `setInterval` while a frame is pending strands them, and no later test could open
    // a menu.
    vi.useFakeTimers({
      now: Date.now(),
      toFake: ["setTimeout", "clearTimeout", "Date"],
    })
    setup.authClient.setState({ status: "ready" })
    flushSync()
    expect(main().getByRole("note")).toHaveTextContent(
      "Disconnected from Google",
    )
    return setup
  }

  function advance(ms: number) {
    vi.advanceTimersByTime(ms)
    flushSync()
  }

  function note() {
    return main().queryByRole("note")
  }

  it("clears a confirmation after its dwell, leaving the status for assistive technology", () => {
    renderDisconnected()

    advance(CONFIRMATION_DWELL_MS - 1)
    expect(note()).toBeInTheDocument()
    advance(1)

    expect(note()).not.toBeInTheDocument()
    expect(
      within(screen.getByRole("banner")).getByRole("status"),
    ).toHaveTextContent("Not connected")
  })

  it("waits while the pointer is over it, and starts again once it leaves", async () => {
    renderDisconnected()
    const notice = main().getByRole("note")

    await fireEvent.pointerEnter(notice)
    advance(3 * CONFIRMATION_DWELL_MS)
    expect(note()).toBeInTheDocument()

    await fireEvent.pointerLeave(notice)
    advance(CONFIRMATION_DWELL_MS - 1)
    expect(note()).toBeInTheDocument()
    advance(1)
    expect(note()).not.toBeInTheDocument()
  })

  it("waits while focus is inside it, and starts again once focus leaves", () => {
    renderDisconnected()
    const dismiss = main().getByRole("button", { name: "Dismiss message" })

    dismiss.focus()
    flushSync()
    advance(3 * CONFIRMATION_DWELL_MS)
    expect(note()).toBeInTheDocument()

    dismiss.blur()
    flushSync()
    advance(CONFIRMATION_DWELL_MS - 1)
    expect(note()).toBeInTheDocument()
    advance(1)
    expect(note()).not.toBeInTheDocument()
  })

  it("gives a newer confirmation a full dwell of its own", () => {
    const { authClient } = renderDisconnected()
    advance(CONFIRMATION_DWELL_MS - 1_000)

    authClient.setState(connected())
    flushSync()
    authClient.setState({ status: "ready" })
    flushSync()
    expect(note()).toHaveTextContent("Disconnected from Google")
    advance(CONFIRMATION_DWELL_MS - 1)
    expect(note()).toBeInTheDocument()
    advance(1)
    expect(note()).not.toBeInTheDocument()
  })

  it("keeps its dwell through an unrelated re-render", async () => {
    const { i18n } = renderDisconnected()
    advance(CONFIRMATION_DWELL_MS - 1_000)

    await i18n.changeLanguage("cy")
    flushSync()
    expect(note()).toHaveTextContent("Wedi datgysylltu o Google")
    advance(1_000)

    expect(note()).not.toBeInTheDocument()
  })

  it("never clears a failure, even one that replaced a confirmation", () => {
    const { authClient } = renderDisconnected()
    advance(CONFIRMATION_DWELL_MS - 1_000)

    authClient.setState({ status: "expired" })
    flushSync()
    authClient.setState({ status: "connecting" })
    flushSync()
    authClient.setState({ status: "expired", lastError: "popup-blocked" })
    flushSync()
    advance(10 * CONFIRMATION_DWELL_MS)

    expect(
      main()
        .getAllByRole("alert")
        .some((alert) =>
          alert.textContent.includes("blocked the Google window"),
        ),
    ).toBe(true)
  })
})

describe("the page notice, API mode (STY-107 D8, D9)", () => {
  it("says a sign-out didn't happen, over a session that carries on", async () => {
    const session = apiConnected()
    renderApiTenant({
      authState: { ...session, lastError: "sign-out-failed" },
      roadmaps,
    })

    const alert = main().getByRole("alert")
    expect(alert).toHaveTextContent("Couldn't sign you out")
    expect(alert).toHaveTextContent(
      "You're still signed in. Try again in a moment.",
    )
    expect(alert).not.toHaveTextContent("reconnect")
    expect(
      await main().findByRole("link", { name: "Product A roadmap" }),
    ).toBeInTheDocument()
  })

  it.each<[string, AuthState, string]>([
    [
      "a sign-out that failed after expiry",
      { status: "expired", lastError: "sign-out-failed" },
      "Couldn't sign you out",
    ],
    [
      "another person's sign-in",
      { status: "ready", lastError: "person-mismatch" },
      "Someone else signed in to the editor in this browser, so this tab signed you out.",
    ],
    [
      "a sign out everywhere that found this session already ended (STY-109 S3)",
      { status: "ready", lastError: "sign-out-all-incomplete" },
      "This session had already ended, so your other sessions are still signed in.",
    ],
    [
      "a sign-in that couldn't start",
      { status: "error", error: "sign-in-failed" },
      "Signing in couldn't start. Try again in a moment.",
    ],
    [
      "a failed check of an expired session",
      { status: "expired", lastError: "session-check-failed" },
      "The editor couldn't check whether you're signed in. Check your internet connection and try again.",
    ],
  ])("announces %s above the page", (_name, authState, text) => {
    if (authState.status === "expired") {
      renderApiTenant({ authState })
    } else {
      renderApiSignIn({ authState })
    }

    // The notice comes first: an expired session's page has its own alert below.
    expect(main().getAllByRole("alert")[0]).toHaveTextContent(text)
  })

  it("confirms a sign-out on the sign-in page it moves the tab to, with no mention of Google (STY-109 D17)", async () => {
    const user = userEvent.setup()
    const { visit } = renderApiTenant({
      authState: apiConnected(),
      roadmaps,
    })

    await signOutFromHeader(user)

    await waitFor(() => {
      expect(refreshAll).toHaveBeenCalled()
    })
    await visit(SignInPage, {
      url: "/sign-in",
      routeId: "/(gate)/sign-in",
      data: { shell: "gate" },
    })
    expect(main().getByRole("note")).toHaveTextContent("Signed out")

    // Only that one move: the next page ends it, as in Sheets mode.
    await goto(resolve("/(gate)/invitations/accept"))
    flushSync()
    expect(main().queryByRole("note")).not.toBeInTheDocument()
  })

  it("shows a startup session check that couldn't answer as one Try again card, with no notice (STY-109 D16)", async () => {
    const user = userEvent.setup()
    const { authClient } = renderWithProviders(FamiliesPage, {
      authMode: "api",
      authState: { status: "error", error: "session-check-failed" },
      url: "/dhcw/families",
      params: { tenantSlug: "dhcw" },
    })

    expect(
      main().getByRole("heading", {
        level: 1,
        name: "Couldn't check your sign-in",
      }),
    ).toBeInTheDocument()
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    await user.click(main().getByRole("button", { name: "Try again" }))
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalledOnce()
  })

  it("confirms nothing when a sign-in is abandoned, with nobody signed in", () => {
    const { authClient } = renderApiSignIn({
      authState: { status: "connecting" },
    })

    authClient.setState({ status: "ready" })
    flushSync()

    expect(main().queryByRole("note")).not.toBeInTheDocument()
  })

  it("is in Welsh", () => {
    renderApiSignIn({
      language: "cy",
      authState: { status: "ready", lastError: "person-mismatch" },
    })

    expect(main().getByRole("alert")).toHaveTextContent(
      "Mewngofnododd rhywun arall i'r golygydd yn y porwr hwn, felly mae'r tab hwn wedi'ch allgofnodi.",
    )
  })
})
