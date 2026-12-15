import { screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import { createTestApiSession } from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { findReconnectDialog } from "@/features/auth/testing/reconnect-dialog"
import { AppError } from "@/lib/errors"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import RoadmapDetailPage from "./roadmap-detail-page.svelte"

import { editItemText } from "../testing/item-dialog"
import {
  ADMIN,
  assignmentsOf,
  CARYS,
  createLeadsPageFixture,
  FAILED,
  findLeadsLine,
  LEAD,
  type LeadsPageFixtureOptions,
  NIA,
  OWAIN,
  READ_ONLY,
  RHYS,
  sessionOf,
  sessionWith,
  VIEWER,
  YOU,
} from "../testing/leads-page"
import {
  chooseFromMore,
  main,
  openMore,
  publish,
  refreshRoadmap,
} from "../testing/roadmap-page"

// STY-180: a roadmap's page in API mode says who leads it, apart from its public product
// lead, and why a member who may not change it can't (STY-168 D4, D9).

const READ_ONLY_NOTE =
  "Only admins and assigned product leads can change this roadmap."

function renderLeadsPage(options: LeadsPageFixtureOptions) {
  const user = userEvent.setup()
  const { renderOptions, ...fixture } = createLeadsPageFixture(options)
  const rendered = renderWithProviders(RoadmapDetailPage, renderOptions)
  return { user, ...fixture, ...rendered }
}

describe("A roadmap's assigned leads, to a member who may change it (STY-180 S1)", () => {
  it("names them under the facts, apart from the public product lead, the reader marked", async () => {
    renderLeadsPage({ answers: [assignmentsOf([YOU, CARYS])] })

    expect(
      await findLeadsLine("Assigned leads: Alex Lead (you) and Carys Evans"),
    ).toBeInTheDocument()
    expect(
      main().getByText("Public product lead: Citizen Services team"),
    ).toBeInTheDocument()
    expect(
      within(main().getByRole("group", { name: "Assigned leads" })).queryByRole(
        "button",
      ),
    ).toBeNull()
  })

  it("says when no one is assigned", async () => {
    renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([], [CARYS])],
    })

    expect(await findLeadsLine("Assigned leads: None")).toBeInTheDocument()
  })

  it("names three and counts the rest", async () => {
    renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS, NIA, OWAIN, RHYS], [])],
    })

    expect(
      await findLeadsLine(
        "Assigned leads: Carys Evans, Nia Williams, Owain Price and 1 other",
      ),
    ).toBeInTheDocument()
  })

  it("shows them as loading, announced, until read", async () => {
    renderLeadsPage({ answers: [new Promise<never>(() => undefined)] })
    await main().findByRole("heading", { level: 3, name: "First now" })

    expect(
      main()
        .getAllByRole("status")
        .filter((status) => status.textContent === "Loading…"),
    ).toHaveLength(1)
    expect(main().queryByText(/Assigned leads:/)).toBeNull()
  })

  it("reads them again with Refresh", async () => {
    const { user, listAssignments } = renderLeadsPage({
      answers: [assignmentsOf([YOU]), assignmentsOf([YOU, CARYS])],
    })
    await findLeadsLine("Assigned leads: Alex Lead (you)")

    await refreshRoadmap(user)

    expect(
      await findLeadsLine("Assigned leads: Alex Lead (you) and Carys Evans"),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
  })

  it("reads both again once while the leads leave out a lead who may change it, never marking them (STY-170 D22)", async () => {
    const { listAssignments, roadmapRepository } = renderLeadsPage({
      // Still left out after the check: shown as read, and not checked again.
      answers: [assignmentsOf([CARYS])],
    })
    const listRoadmaps = vi.spyOn(roadmapRepository, "listRoadmaps")

    expect(
      await findLeadsLine("Assigned leads: Carys Evans"),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
    expect(listRoadmaps).toHaveBeenCalledTimes(1)
    expect(main().queryByText(/\(you\)/)).toBeNull()
  })

  it("marks the reader once a read again names them (STY-170 D22)", async () => {
    const { listAssignments } = renderLeadsPage({
      answers: [assignmentsOf([CARYS]), assignmentsOf([YOU, CARYS])],
    })

    expect(
      await findLeadsLine("Assigned leads: Alex Lead (you) and Carys Evans"),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
  })
})

describe("More's Assigned leads (STY-180, STY-168 D9)", () => {
  it("offers an Admin how many lead it, and opens them (STY-168 D4)", async () => {
    const { user } = renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS, RHYS], [CARYS, RHYS])],
    })
    await findLeadsLine("Assigned leads: Carys Evans and Rhys Pritchard")

    await chooseFromMore(user, "Assigned leads (2)")

    const panel = await screen.findByRole("dialog", { name: "Assigned leads" })
    expect(
      within(panel).getByRole("heading", {
        name: "Who can edit this roadmap (2)",
      }),
    ).toBeInTheDocument()
  })

  it("names no count until they are read", async () => {
    const { user } = renderLeadsPage({
      permissions: ADMIN,
      answers: [new Promise<never>(() => undefined)],
    })
    await main().findByRole("heading", { level: 1, name: "Product A roadmap" })

    const menu = await openMore(user)
    expect(
      within(menu).getByRole("menuitem", { name: "Assigned leads" }),
    ).toBeInTheDocument()
  })

  it("is offered to a lead of the roadmap", async () => {
    const { user } = renderLeadsPage({
      answers: [assignmentsOf([YOU], [YOU])],
    })
    await findLeadsLine("Assigned leads: Alex Lead (you)")

    const menu = await openMore(user)
    expect(
      within(menu).getByRole("menuitem", { name: "Assigned leads (1)" }),
    ).toBeInTheDocument()
  })

  it("is not offered to a Product Lead who doesn't lead the roadmap", async () => {
    const { user } = renderLeadsPage({
      answers: [assignmentsOf([CARYS], [])],
    })
    await findLeadsLine("Assigned leads: Carys Evans")

    const menu = await openMore(user)
    expect(
      within(menu).queryByRole("menuitem", { name: /Assigned leads/ }),
    ).toBeNull()
  })

  it("is withheld, and the session checked, once the API no longer tells who may be assigned (D9)", async () => {
    const { user, authClient } = renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS], null)],
    })
    await findLeadsLine("Assigned leads: Carys Evans")

    await waitFor(() => {
      expect(
        authClient.mode === "api" && authClient.refreshSession,
      ).toHaveBeenCalled()
    })
    const menu = await openMore(user)
    expect(
      within(menu).queryByRole("menuitem", { name: /Assigned leads/ }),
    ).toBeNull()
  })

  it("checks the session again after a read that fails while withheld", async () => {
    const { user, authClient } = renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS], null), ...FAILED],
    })
    await findLeadsLine("Assigned leads: Carys Evans")
    const refreshSession =
      authClient.mode === "api" ? authClient.refreshSession : undefined
    await waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(1)
    })

    await refreshRoadmap(user)

    await main().findByText("Couldn't load the assigned leads")
    await waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(2)
    })
  })

  it("stays withheld once the session expires", async () => {
    const { user, authClient } = renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS], null)],
    })
    await findLeadsLine("Assigned leads: Carys Evans")

    flushSync(() => {
      authClient.setState({ status: "expired", session: sessionOf(ADMIN) })
    })

    expect(
      await screen.findByText("Your session has expired"),
    ).toBeInTheDocument()
    const menu = await openMore(user)
    expect(
      within(menu).queryByRole("menuitem", { name: /Assigned leads/ }),
    ).toBeNull()
  })

  it("brings More to an Admin the roadmap still reads as read-only to", async () => {
    const { user } = renderLeadsPage({
      permissions: ADMIN,
      rights: READ_ONLY,
      answers: [assignmentsOf([CARYS], [CARYS])],
    })
    await findLeadsLine(/^View only/)

    const menu = await openMore(user)
    expect(
      within(menu).getByRole("menuitem", { name: "Assigned leads (1)" }),
    ).toBeInTheDocument()
  })
})

describe("Why a roadmap is read-only, to a member who may not change it (STY-180 S1, STY-168 D9)", () => {
  it.each([
    {
      who: "anyone, when no one leads it",
      permissions: LEAD,
      leads: [],
      cue: "View only — no product leads are assigned yet. Ask an admin to assign a lead.",
    },
    {
      who: "a Product Lead, naming its one lead",
      permissions: LEAD,
      leads: [CARYS],
      cue: "View only — led by Carys Evans. Ask Carys Evans or an admin if you need edit access.",
    },
    {
      who: "a Product Lead, naming its leads",
      permissions: LEAD,
      leads: [CARYS, RHYS],
      cue: "View only — led by Carys Evans and Rhys Pritchard. Ask an assigned lead or an admin if you need edit access.",
    },
    {
      who: "a Viewer, pointing to an admin alone",
      permissions: VIEWER,
      leads: [CARYS],
      cue: "View only — led by Carys Evans. Ask an admin if you need edit access.",
    },
  ])("tells $who", async ({ permissions, leads, cue }) => {
    renderLeadsPage({
      rights: READ_ONLY,
      permissions,
      answers: [assignmentsOf(leads, permissions.length ? [] : null)],
    })

    expect(await findLeadsLine(cue)).toBeInTheDocument()
    expect(main().getByText("View only").tagName).toBe("STRONG")
    expect(main().queryByText(READ_ONLY_NOTE)).toBeNull()
    expect(main().queryByText(/Assigned leads:/)).toBeNull()
    // Refresh stands alone: no More, so no disabled or hidden edit controls.
    expect(main().getByRole("button", { name: "Refresh" })).toBeInTheDocument()
    expect(main().queryByRole("button", { name: "More" })).toBeNull()
  })

  it("names a lead with markup in their name as written", async () => {
    renderLeadsPage({
      rights: READ_ONLY,
      permissions: VIEWER,
      answers: [
        assignmentsOf(
          [{ personId: "p-x", displayName: "<strong>Sam</strong> {{x}}" }],
          null,
        ),
      ],
    })

    expect(
      await findLeadsLine(
        "View only — led by <strong>Sam</strong> {{x}}. Ask an admin if you need edit access.",
      ),
    ).toBeInTheDocument()
  })

  it("speaks Welsh", async () => {
    renderLeadsPage({
      rights: READ_ONLY,
      answers: [assignmentsOf([CARYS, RHYS, NIA])],
      language: "cy",
    })

    expect(
      await findLeadsLine(
        "Gweld yn unig — dan arweiniad Carys Evans, Rhys Pritchard a Nia Williams. Gofynnwch i arweinydd penodedig neu weinyddwr os oes angen mynediad golygu arnoch chi.",
      ),
    ).toBeInTheDocument()
  })

  it("never names the reader, and reads both again once, while the reads disagree", async () => {
    const { listAssignments, roadmapRepository } = renderLeadsPage({
      rights: READ_ONLY,
      // Still named after the check: shown without them, and not checked again.
      answers: [assignmentsOf([YOU, CARYS])],
    })
    const listRoadmaps = vi.spyOn(roadmapRepository, "listRoadmaps")

    expect(
      await findLeadsLine(
        "View only — led by Carys Evans. Ask Carys Evans or an admin if you need edit access.",
      ),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
    expect(listRoadmaps).toHaveBeenCalledTimes(1)
    expect(main().queryByText(/Alex Lead/)).toBeNull()
  })

  it("settles once a read again agrees", async () => {
    const { listAssignments } = renderLeadsPage({
      rights: READ_ONLY,
      answers: [assignmentsOf([YOU, CARYS]), assignmentsOf([CARYS])],
    })

    expect(
      await findLeadsLine(
        "View only — led by Carys Evans. Ask Carys Evans or an admin if you need edit access.",
      ),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
  })
})

describe("When the leads can't be read (STY-180 S5)", () => {
  it("says so with Retry, claiming no leads, and keeps the general read-only line", async () => {
    const { user, listAssignments } = renderLeadsPage({
      rights: READ_ONLY,
      // The read and its two retries fail.
      answers: [...FAILED, assignmentsOf([CARYS])],
    })

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't load the assigned leads")
    expect(main().getByText(READ_ONLY_NOTE)).toBeInTheDocument()
    expect(main().queryByText(/View only/)).toBeNull()
    // The roadmap still reads.
    expect(
      main().getByRole("heading", { level: 3, name: "First now" }),
    ).toBeInTheDocument()

    await user.click(within(alert).getByRole("button", { name: "Retry" }))

    expect(
      await findLeadsLine(/^View only — led by Carys Evans\./),
    ).toBeInTheDocument()
    expect(main().queryByText("Couldn't load the assigned leads")).toBeNull()
    expect(listAssignments).toHaveBeenCalledTimes(4)
  })

  it("claims no leads to a member who may change the roadmap", async () => {
    renderLeadsPage({ answers: FAILED })

    await main().findByText("Couldn't load the assigned leads")
    expect(main().queryByText(/Assigned leads:/)).toBeNull()
  })

  it("keeps the leads read before the session expired, and reads none while it is", async () => {
    const session = createTestApiSession()
    const { authClient, listAssignments } = renderLeadsPage({
      answers: [assignmentsOf([YOU, CARYS])],
    })
    await findLeadsLine("Assigned leads: Alex Lead (you) and Carys Evans")

    flushSync(() => {
      authClient.setState({ status: "expired", session })
    })

    expect(
      await screen.findByText("Your session has expired"),
    ).toBeInTheDocument()
    expect(
      await findLeadsLine("Assigned leads: Alex Lead (you) and Carys Evans"),
    ).toBeInTheDocument()
    expect(main().queryByText("Couldn't load the assigned leads")).toBeNull()
    expect(listAssignments).toHaveBeenCalledTimes(1)
  })
})

describe("Sheets mode (STY-180 S1)", () => {
  it("shows no assigned leads, and offers none in More", async () => {
    const user = userEvent.setup()
    renderWithProviders(RoadmapDetailPage, {
      url: "/roadmaps/producta",
      routeId: "/roadmaps/[roadmapId]",
      params: { roadmapId: "producta" },
      authState: connected,
      roadmaps: [createTestRoadmap("producta", "Product A roadmap")],
      roadmapItems: { producta: [] },
    })
    await main().findByRole("heading", { level: 1, name: "Product A roadmap" })

    expect(main().queryByText(/Assigned leads/)).toBeNull()
    expect(main().queryByText(/View only/)).toBeNull()
    const menu = await openMore(user)
    expect(
      within(menu).queryByRole("menuitem", { name: /Assigned leads/ }),
    ).toBeNull()
  })
})

describe("Access changing mid-edit (STY-181)", () => {
  it("shows a demoted lead the Viewer cue and keeps the edit until Discard", async () => {
    const { user, authClient, roadmapRepository } = renderLeadsPage({
      answers: [assignmentsOf([YOU, CARYS]), assignmentsOf([CARYS], null)],
    })
    await findLeadsLine(/Alex Lead/)
    if (authClient.mode !== "api") throw new Error("Expected API mode")
    vi.mocked(authClient.refreshSession).mockImplementation(() => {
      authClient.setState(sessionWith(VIEWER))
      return Promise.resolve()
    })
    await editItemText(user, "First now", "Title", "My title")
    roadmapRepository.coLead((roadmaps) => {
      for (const roadmap of roadmaps) Object.assign(roadmap, READ_ONLY)
    })
    vi.spyOn(roadmapRepository, "publishRoadmapChanges").mockRejectedValue(
      new AppError("forbidden"),
    )
    await publish(user)

    const notice = await main().findByRole("alert")
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(notice).toHaveTextContent(
      "You can no longer change this roadmap. Ask an assigned lead or an admin for access.",
    )
    await findLeadsLine(
      "View only — led by Carys Evans. Ask an admin if you need edit access.",
    )
    expect(main().queryByRole("button", { name: "Publish changes" })).toBeNull()
    expect(main().getByText("Changed")).toBeInTheDocument()
    await user.click(
      main().getByRole("button", { name: "Discard all changes" }),
    )
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Discard all changes",
      }),
    )
    expect(notice).not.toBeInTheDocument()
    expect(main().queryByText("My title")).toBeNull()
  })

  it.each([
    {
      action: "Publish changes",
      method: "publishRoadmapChanges",
      send: (user: ReturnType<typeof userEvent.setup>, name: string) =>
        user.click(main().getByRole("button", { name })),
    },
    {
      action: "Unpublish roadmap",
      method: "setRoadmapPublished",
      send: chooseFromMore,
    },
  ] as const)(
    "expires the session on a 401 from $action, and asks to reconnect on retry",
    async ({ action, method, send }) => {
      const { user, authClient, roadmapRepository } = renderLeadsPage({
        answers: [assignmentsOf([YOU])],
      })
      await findLeadsLine(/Alex Lead/)
      await editItemText(user, "First now", "Title", "My title")
      const write = vi
        .spyOn(roadmapRepository, method)
        .mockRejectedValue(new AppError("unauthenticated"))
      await send(user, action)
      await user.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: action,
        }),
      )

      await screen.findByText("Your session has expired")
      expect(
        authClient.mode === "api" && authClient.refreshSession,
      ).not.toHaveBeenCalled()
      expect(main().getByText("Changed")).toBeInTheDocument()
      await send(user, action)
      expect(await findReconnectDialog()).toBeVisible()
      expect(write).toHaveBeenCalledOnce()
    },
  )
})
