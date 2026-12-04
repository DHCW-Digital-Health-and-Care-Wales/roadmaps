import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { signOutFromHeader } from "@/features/auth/testing/account-menu"
import { renderWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "./pending-changes"

const roadmap = createTestRoadmap("producta", "Product A roadmap")
const QUESTION = "Discard your changes and sign out?"

/** The API workspace, with a change to a roadmap pending in this tab when asked. */
async function renderWorkspace({ pending }: { pending: boolean }) {
  const rendered = await renderWithProviders({
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    path: "/dhcw/",
    // Listed, so a read keeps the change made to it.
    roadmaps: [roadmap],
  })
  if (pending) {
    act(() => {
      rendered.heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Product A edited" }),
        )
    })
  }
  return { ...rendered, user: userEvent.setup() }
}

const pendingCount = (
  heldState: Awaited<ReturnType<typeof renderWorkspace>>["heldState"],
) => heldState.pendingChanges.changedRoadmapCount()

describe("Sign out with changes pending (STY-109 D10)", () => {
  it("asks whether to discard them, naming each roadmap as a link, with no way to keep them", async () => {
    const { user } = await renderWorkspace({ pending: true })

    await signOutFromHeader(user)

    const dialog = await screen.findByRole("alertdialog", { name: QUESTION })
    expect(dialog).toHaveAccessibleDescription(
      "1 roadmap has unpublished changes in this tab. Signing out discards them, and this can't be undone.",
    )
    expect(
      within(dialog).getByRole("link", { name: "Product A roadmap" }),
    ).toHaveAttribute("href", "/dhcw/roadmaps/producta")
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
    const { user, authClient, heldState } = await renderWorkspace({
      pending: true,
    })
    await signOutFromHeader(user)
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
    const { user, authClient, heldState } = await renderWorkspace({
      pending: true,
    })
    await signOutFromHeader(user)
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
    const rendered = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(session),
      path: "/cwm-aur/",
      roadmaps: [roadmap],
    })
    act(() => {
      // The same roadmap id in another tenant is another roadmap.
      rendered.heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "DHCW's edit" }),
        )
    })
    const user = userEvent.setup()

    await signOutFromHeader(user)

    const dialog = await screen.findByRole("alertdialog", { name: QUESTION })
    expect(dialog).toHaveAccessibleDescription(
      "1 roadmap has unpublished changes in this tab. Signing out discards them, and this can't be undone.",
    )
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument()

    act(() => {
      rendered.heldState.pendingChanges
        .storeFor("cwm-aur")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur's edit" }),
        )
    })

    expect(dialog).toHaveAccessibleDescription(
      "2 roadmaps have unpublished changes in this tab. Signing out discards them, and this can't be undone.",
    )
    expect(within(dialog).getAllByRole("link")).toHaveLength(1)
    expect(
      within(dialog).getByRole("link", { name: "Product A roadmap" }),
    ).toHaveAttribute("href", "/cwm-aur/roadmaps/producta")
  })
})

describe("Sign out with nothing pending (STY-109 D10)", () => {
  it("signs out at once, asking nothing", async () => {
    const { user, authClient } = await renderWorkspace({ pending: false })

    await signOutFromHeader(user)

    await waitFor(() => {
      expect(authClient.disconnect).toHaveBeenCalledOnce()
    })
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
  })
})
