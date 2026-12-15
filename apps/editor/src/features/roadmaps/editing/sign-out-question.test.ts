import { render, screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import { page } from "$app/state"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { parseHashRouteUrl } from "@/lib/hash-route-url"
import { connected } from "@/test/connected-state"
import { setMockPage } from "@/test/kit-mocks.svelte.ts"
import {
  createTestServices,
  type TestServicesOptions,
} from "@/test/test-services"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import ContractsTestHost from "../testing/contracts-test-host.svelte"
import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { editRoadmap } from "./pending-changes"
import SignOutQuestionTestHarness from "./sign-out-question.test.harness.svelte"

const PRODUCT_A = createTestRoadmap("producta", "Product A roadmap")
const PRODUCT_B = createTestRoadmap("productb", "Product B roadmap")
const PRODUCT_C = createTestRoadmap("productc", "Product C roadmap")
const ROADMAPS = [PRODUCT_A, PRODUCT_B, PRODUCT_C]
const QUESTION = "Discard your changes and sign out?"

function renderQuestion({
  url = "/dhcw/",
  scope = "dhcw",
  ...options
}: TestServicesOptions & {
  url?: string
  scope?: string | null
} = {}) {
  setMockPage({
    url,
    params: scope ? { tenantSlug: scope } : {},
  })
  const services = createTestServices(options)
  const rendered = render(ContractsTestHost, {
    queryClient: services.queryClient,
    authClient: services.authClient,
    heldState: services.heldState,
    roadmapRepositoryFor: services.roadmapRepositoryFor,
    assignmentsRepositoryFor: services.assignmentsRepositoryFor,
    i18n: services.i18n,
    scope,
    component: SignOutQuestionTestHarness,
  })
  return {
    ...rendered,
    ...services,
    user: userEvent.setup(),
    requestDisconnect: async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(
        screen.getByRole("button", { name: "Request disconnect" }),
      )
    },
  }
}

/** The API workspace, with a change to a roadmap pending in this tab when asked. */
async function renderApiWorkspace({ pending }: { pending: boolean }) {
  const rendered = renderQuestion({
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    url: "/dhcw/",
    scope: "dhcw",
    roadmaps: [PRODUCT_A],
  })
  await waitFor(() => {
    expect(rendered.queryClient.isFetching()).toBe(0)
  })
  if (pending) {
    rendered.heldState.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, PRODUCT_A, { title: "Product A edited" }),
      )
    flushSync()
  }
  return rendered
}

const pendingCount = (
  heldState: Awaited<ReturnType<typeof renderApiWorkspace>>["heldState"],
) => heldState.pendingChanges.changedRoadmapCount()

const currentPathname = () => parseHashRouteUrl(page.url).pathname

describe("Sign out with changes pending (STY-109 D10)", () => {
  it("asks whether to discard them, naming each roadmap as a link, with no way to keep them", async () => {
    const { user, requestDisconnect } = await renderApiWorkspace({
      pending: true,
    })

    await requestDisconnect(user)

    const dialog = await screen.findByRole("alertdialog", { name: QUESTION })
    expect(dialog).toHaveAccessibleDescription(
      "1 roadmap has unpublished changes in this tab. Signing out discards them, and this can't be undone.",
    )
    expect(
      within(dialog).getByRole("link", { name: "Product A roadmap" }),
    ).toHaveAttribute("href", "#/dhcw/roadmaps/producta")
    expect(
      within(dialog).getByRole("button", {
        name: "Discard changes and sign out",
      }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole("button", {
        name: "Keep changes and disconnect",
      }),
    ).not.toBeInTheDocument()
    expect(within(dialog).queryByRole("button", { name: /Keep/ })).toBeNull()
  })

  it("leaves everything as it was on Cancel", async () => {
    const { user, authClient, heldState, requestDisconnect } =
      await renderApiWorkspace({ pending: true })
    await requestDisconnect(user)
    const dialog = await screen.findByRole("alertdialog", { name: QUESTION })

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(authClient.disconnect).not.toHaveBeenCalled()
    expect(authClient.getSnapshot().status).toBe("connected")
    expect(pendingCount(heldState)).toBe(1)
  })

  it("signs out once on confirming, and the session's end, not the click, discards the changes", async () => {
    const { user, authClient, heldState, requestDisconnect } =
      await renderApiWorkspace({ pending: true })
    await requestDisconnect(user)
    const dialog = await screen.findByRole("alertdialog", { name: QUESTION })
    // What the tab still held when the sign-out was called; the fake's own disconnect
    // then ends the session, and the test services discard what was held.
    const endSession = authClient.disconnect.getMockImplementation()
    let heldAtSignOut = -1
    authClient.disconnect.mockImplementationOnce(() => {
      heldAtSignOut = pendingCount(heldState)
      endSession?.()
    })

    await user.click(
      within(dialog).getByRole("button", {
        name: "Discard changes and sign out",
      }),
    )

    expect(authClient.disconnect).toHaveBeenCalledOnce()
    expect(heldAtSignOut).toBe(1)
    await waitFor(() => {
      expect(pendingCount(heldState)).toBe(0)
    })
    expect(authClient.getSnapshot().status).toBe("ready")
  })
})

describe("Sign out with changes pending in two tenants (STY-129 S3)", () => {
  const [dhcw] = createTestApiSession().memberships
  if (!dhcw) throw new Error("No DHCW membership")
  const session = createTestApiSession({
    memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
  })

  it("counts every tenant's changes in the tab, naming only the open workspace's roadmaps", async () => {
    const rendered = renderQuestion({
      authMode: "api",
      authState: apiConnected(session),
      url: "/cwm-aur/",
      scope: "cwm-aur",
      roadmaps: [PRODUCT_A],
    })
    await waitFor(() => {
      expect(rendered.queryClient.isFetching()).toBe(0)
    })
    // The same roadmap id in another tenant is another roadmap.
    rendered.heldState.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, PRODUCT_A, { title: "DHCW's edit" }),
      )
    flushSync()

    await rendered.requestDisconnect(rendered.user)

    const dialog = await screen.findByRole("alertdialog", { name: QUESTION })
    expect(dialog).toHaveAccessibleDescription(
      "1 roadmap has unpublished changes in this tab. Signing out discards them, and this can't be undone.",
    )
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument()

    rendered.heldState.pendingChanges
      .storeFor("cwm-aur")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, PRODUCT_A, { title: "Cwm Aur's edit" }),
      )
    flushSync()

    expect(dialog).toHaveAccessibleDescription(
      "2 roadmaps have unpublished changes in this tab. Signing out discards them, and this can't be undone.",
    )
    expect(within(dialog).getAllByRole("link")).toHaveLength(1)
    expect(
      within(dialog).getByRole("link", { name: "Product A roadmap" }),
    ).toHaveAttribute("href", "#/cwm-aur/roadmaps/producta")
  })
})

describe("Sign out with nothing pending (STY-109 D10)", () => {
  it("signs out at once, asking nothing", async () => {
    const { user, authClient, requestDisconnect } = await renderApiWorkspace({
      pending: false,
    })

    await requestDisconnect(user)

    await waitFor(() => {
      expect(authClient.disconnect).toHaveBeenCalledOnce()
    })
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
  })
})

describe("Disconnect's question (D2)", () => {
  const sheetsKeys = roadmapKeysFor(null)
  const total = (count: number) =>
    count === 1
      ? "1 roadmap has unpublished changes"
      : `${String(count)} roadmaps have unpublished changes`

  async function renderSheetsWorkspace(options: TestServicesOptions = {}) {
    const rendered = renderQuestion({
      authMode: "sheets",
      authState: connected,
      url: "/families",
      scope: null,
      roadmaps: ROADMAPS,
      ...options,
    })
    await waitFor(() => {
      expect(rendered.queryClient.isFetching()).toBe(0)
    })
    const markChanged = (roadmap: Roadmap) => {
      rendered.heldState.pendingChanges.storeFor(null).update(roadmap.id, () =>
        editRoadmap(NO_CHANGES, roadmap, {
          title: `${roadmap.title.en} edited`,
        }),
      )
      flushSync()
    }
    const askToDisconnect = async () => {
      await rendered.requestDisconnect(rendered.user)
      return within(await screen.findByRole("alertdialog"))
    }
    return { ...rendered, markChanged, askToDisconnect }
  }

  it("names each roadmap with unpublished changes as a link to it", async () => {
    const { markChanged, askToDisconnect } = await renderSheetsWorkspace()
    markChanged(PRODUCT_A)
    markChanged(PRODUCT_B)

    const question = await askToDisconnect()

    const list = question.getByRole("list", { name: total(2) })
    expect(
      within(list)
        .getAllByRole("link")
        .map((link) => [link.textContent.trim(), link.getAttribute("href")]),
    ).toEqual([
      ["Product A roadmap", "#/roadmaps/producta"],
      ["Product B roadmap", "#/roadmaps/productb"],
    ])
  })

  it("closes on choosing one, leaving the connection and the changes, and moves focus to its page", async () => {
    const { user, authClient, heldState, markChanged, askToDisconnect } =
      await renderSheetsWorkspace()
    markChanged(PRODUCT_A)
    markChanged(PRODUCT_B)

    const question = await askToDisconnect()
    const link = question.getByRole("link", { name: "Product B roadmap" })
    expect(link).toHaveAttribute("href", "#/roadmaps/productb")
    await user.click(link)

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveFocus()
    })
    expect(authClient.disconnect).not.toHaveBeenCalled()
    expect(heldState.pendingChanges.changedRoadmapCount()).toBe(2)
  })

  it("stays open for a link opened elsewhere, with a modifier key", async () => {
    const { user, markChanged, askToDisconnect } = await renderSheetsWorkspace()
    markChanged(PRODUCT_A)
    markChanged(PRODUCT_B)

    const question = await askToDisconnect()
    const link = question.getByRole("link", { name: "Product B roadmap" })
    // Prevent jsdom's default hash jump on modified click, matching a real browser
    // opening the link in a new tab while leaving the current tab in place.
    link.addEventListener("click", (event) => {
      if (event.ctrlKey) event.preventDefault()
    })
    await user.keyboard("{Control>}")
    await user.click(link)
    await user.keyboard("{/Control}")

    expect(screen.getByRole("alertdialog")).toBeInTheDocument()
    expect(currentPathname()).toBe("/families")
  })

  it("follows the changes while it is open, as a read can drop a roadmap's", async () => {
    const { queryClient, markChanged, askToDisconnect } =
      await renderSheetsWorkspace()
    markChanged(PRODUCT_A)
    markChanged(PRODUCT_B)
    const question = await askToDisconnect()
    expect(question.getAllByRole("link")).toHaveLength(2)

    // A co-lead removed Product B from the list: its changes go with it.
    queryClient.setQueryData(
      sheetsKeys.list(),
      ROADMAPS.filter(({ id }) => id !== "productb"),
    )
    flushSync()

    await waitFor(() => {
      expect(
        question.queryByRole("link", { name: "Product B roadmap" }),
      ).not.toBeInTheDocument()
    })
    expect(question.getByRole("list", { name: total(1) })).toBeInTheDocument()
    expect(
      question.getByText(/You've changed 1 roadmap without publishing/),
    ).toBeInTheDocument()
  })

  it("disconnects when a read leaves nothing to keep while it is open", async () => {
    const { queryClient, authClient, markChanged, askToDisconnect } =
      await renderSheetsWorkspace()
    markChanged(PRODUCT_A)
    await askToDisconnect()

    queryClient.setQueryData(sheetsKeys.list(), [])
    flushSync()

    await waitFor(() => {
      expect(authClient.disconnect).toHaveBeenCalledTimes(1)
    })
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
  })

  it("keeps its count and names none while the roadmaps are being read again", async () => {
    const repository = createInMemoryRoadmapRepository(ROADMAPS)
    const { queryClient, markChanged, askToDisconnect } =
      await renderSheetsWorkspace({ repository })
    markChanged(PRODUCT_A)
    const { held, release, released } = holdCall(
      repository.listRoadmaps.bind(repository),
    )
    vi.spyOn(repository, "listRoadmaps").mockImplementation(held)
    const resetting = queryClient.resetQueries({ queryKey: sheetsKeys.list() })
    flushSync()

    const question = await askToDisconnect()

    expect(
      question.getByText(/You've changed 1 roadmap without publishing/),
    ).toBeInTheDocument()
    expect(question.queryByRole("list")).not.toBeInTheDocument()
    release()
    await released
    await resetting
    flushSync()
  })
})
