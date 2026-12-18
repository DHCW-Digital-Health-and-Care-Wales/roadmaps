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
import { flushMicrotasks } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "./pending-changes"
import {
  createControlledScratchRepository,
  written,
} from "./testing/controlled-scratch-repository"

const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
const VERSION_2 = "0190f1c2-0000-7000-8000-0000000000b2"
const T1 = Date.parse("2026-12-18T10:00:00.000Z")
const roadmap = createTestRoadmap("producta", "Product A roadmap", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  canEdit: true,
})
const roadmapB = createTestRoadmap("productb", "Product B roadmap", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000011",
  canEdit: true,
})
const QUESTION = "Discard unsynced edits and sign out?"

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
      "1 roadmap has unsynced edits in this tab. Signing out discards them, and this can't be undone. Any private edits already synced stay safe on your account.",
    )
    expect(
      within(dialog).getByRole("list", {
        name: "1 roadmap with unsynced edits",
      }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("link", { name: "Product A roadmap" }),
    ).toHaveAttribute("href", "/dhcw/roadmaps/producta")
    expect(
      within(dialog).getByRole("button", {
        name: "Discard and sign out",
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
        name: "Discard and sign out",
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
      "1 roadmap has unsynced edits in this tab. Signing out discards them, and this can't be undone. Any private edits already synced stay safe on your account.",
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
      "2 roadmaps have unsynced edits in this tab. Signing out discards them, and this can't be undone. Any private edits already synced stay safe on your account.",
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

describe("Sign out with synced vs unsynced private edits (STY-198 S1)", () => {
  it("signs out immediately without warning when all private edits are synced to the server", async () => {
    const scratchDouble = createControlledScratchRepository()
    const { authClient, heldState } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      path: "/dhcw/",
      roadmaps: [roadmap],
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    })
    const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
    await act(async () => {
      const hyd = controller?.hydrate(roadmap, [])
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
      await hyd
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Synced title" }),
        )
      await flushMicrotasks()
      scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
      await flushMicrotasks()
    })
    expect(heldState.pendingChanges.changedRoadmapCount()).toBe(1)

    const user = userEvent.setup()
    await signOutFromHeader(user)

    await waitFor(() => {
      expect(authClient.disconnect).toHaveBeenCalledOnce()
    })
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    expect(scratchDouble.discards).toHaveLength(0)
  })

  it("lists only roadmaps with unsynced edits and signs out automatically if the last one finishes syncing while open", async () => {
    const scratchDouble = createControlledScratchRepository()
    const { authClient, heldState } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      path: "/dhcw/",
      roadmaps: [roadmap, roadmapB],
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    })
    const ctrlA = heldState.scratchSync.controllerFor("dhcw", "producta")
    const ctrlB = heldState.scratchSync.controllerFor("dhcw", "productb")
    await act(async () => {
      const h1 = ctrlA?.hydrate(roadmap, [])
      const h2 = ctrlB?.hydrate(roadmapB, [])
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
      await Promise.all([h1, h2])

      // Roadmap A syncs cleanly; Roadmap B stays in-flight (unsynced).
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Synced A" }),
        )
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("productb", () =>
          editRoadmap(NO_CHANGES, roadmapB, { title: "In-flight B" }),
        )
      await flushMicrotasks()
      scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
      await flushMicrotasks()
    })

    const user = userEvent.setup()
    await signOutFromHeader(user)

    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getAllByRole("link")).toHaveLength(1)
    expect(
      within(dialog).getByRole("link", { name: "Product B roadmap" }),
    ).toHaveAttribute("href", "/dhcw/roadmaps/productb")
    expect(
      within(dialog).queryByRole("link", { name: "Product A roadmap" }),
    ).not.toBeInTheDocument()

    // Roadmap B finishes syncing while the dialog is open -> proceeds with sign-out.
    await act(async () => {
      scratchDouble.writes[1]?.control.resolve(written(VERSION_2, T1))
      await flushMicrotasks()
    })
    await waitFor(() => {
      expect(authClient.disconnect).toHaveBeenCalledOnce()
    })
  })
})
