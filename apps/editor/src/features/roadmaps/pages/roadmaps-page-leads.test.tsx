import { waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { Permission } from "@/domain/auth/api-session"
import { createTestApiSession } from "@/domain/auth/testing/test-api-session"
import type {
  Lead,
  RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
import { AppError } from "@/lib/errors"
import { renderWithProviders } from "@/test/render-with-providers"

import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  ADMIN,
  CARYS,
  FAILED,
  LEAD,
  READ_ONLY,
  RHYS,
  sessionWith,
  VIEWER,
  YOU,
} from "../testing/leads-page"
import { main } from "../testing/roadmap-page"

// STY-170 S2, S4: every member sees who leads each roadmap on the API-mode roadmap list,
// read beside the roadmaps through one hook, the two reads reconciled (D8, D17–D22).

/** Two roadmaps: the reader may edit the NHS Wales App and only read Pathology results. */
const APP = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  itemsLocation: "uuid-app",
  productLead: "Ffion Morgan",
})
const RESULTS = createTestRoadmap("pathology-results", "Pathology results", {
  itemsLocation: "uuid-results",
  canEdit: false,
  canPublish: false,
})

/** The tenant's assignments: `app`'s leads, then `results`'. */
function leads(app: readonly Lead[], results: readonly Lead[] = [RHYS]) {
  return {
    assignments: [
      ...app.map((lead) => ({ roadmapLocation: "uuid-app", ...lead })),
      ...results.map((lead) => ({ roadmapLocation: "uuid-results", ...lead })),
    ],
    assignableMembers: [],
  } satisfies RoadmapAssignments
}

/**
 * The roadmap list, `listed` read first and `reread` (if given) on every read after,
 * its assignments read with each of `answers` in turn, the last for good.
 */
async function renderList({
  permissions = LEAD,
  answers,
  listed = [APP, RESULTS],
  reread,
}: {
  permissions?: readonly Permission[]
  answers: Parameters<typeof createTestAssignmentsRepository>[0]
  listed?: readonly Roadmap[]
  reread?: readonly Roadmap[]
}) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(listed)
  const firstRead = repository.listRoadmaps.bind(repository)
  const listRoadmaps = vi.spyOn(repository, "listRoadmaps")
  if (reread) {
    listRoadmaps.mockImplementation((options) =>
      listRoadmaps.mock.calls.length > 1
        ? Promise.resolve([...reread])
        : firstRead(options),
    )
  }
  const assignments = createTestAssignmentsRepository(answers)
  const rendered = await renderWithProviders({
    authMode: "api",
    authState: sessionWith(permissions),
    path: "/dhcw/",
    repository,
    assignmentsRepositoryFor: (tenantSlug) =>
      tenantSlug === "dhcw" ? assignments.repository : null,
  })
  if (listed.length > 0) await main().findAllByRole("list")
  return {
    user,
    repository,
    listRoadmaps,
    listAssignments: assignments.listAssignments,
    ...rendered,
  }
}

function card(title: string) {
  const link = main().getByRole("link", { name: title })
  const item = link.closest("li")
  if (!item) throw new Error(`no card for ${title}`)
  return within(item)
}

/** Whether `title`'s card shows its leads loading. */
function loadsLeads(title: string) {
  const item = main().getByRole("link", { name: title }).closest("li")
  return item?.querySelector('[data-slot="skeleton"]') != null
}

function refreshButton() {
  return main().getByRole("button", { name: "Refresh" })
}

describe("Every member sees each roadmap's assigned leads (STY-170 S2)", () => {
  it.each([
    {
      reader: "a Product Lead",
      permissions: LEAD,
      listed: [APP, RESULTS],
      app: [YOU, CARYS],
      named: "Alex Lead (you) and Carys Evans",
      offersSwitch: true,
    },
    {
      reader: "an Admin",
      permissions: ADMIN,
      listed: [APP, { ...RESULTS, canEdit: true }],
      app: [CARYS, RHYS],
      named: "Carys Evans and Rhys Pritchard",
      offersSwitch: false,
    },
    {
      reader: "a Viewer",
      permissions: VIEWER,
      listed: [{ ...APP, ...READ_ONLY }, RESULTS],
      app: [CARYS],
      named: "Carys Evans",
      offersSwitch: false,
    },
  ])(
    "names them on every card to $reader, in place of the public product lead",
    async ({ permissions, listed, app, named, offersSwitch }) => {
      await renderList({ permissions, listed, answers: [leads(app, [])] })

      expect(
        await card("NHS Wales App").findByText(`Assigned leads: ${named}`),
      ).toBeInTheDocument()
      expect(
        card("Pathology results").getByText("Assigned leads: None"),
      ).toBeInTheDocument()
      expect(main().queryByText(/Public product lead/)).toBeNull()
      expect(
        main().queryByRole("group", { name: "Roadmaps view" }) !== null,
      ).toBe(offersSwitch)
      expect(main().queryAllByText("Assigned to you").length > 0).toBe(
        offersSwitch,
      )
    },
  )

  it("claims no leads while they are first read", async () => {
    await renderList({ answers: [new Promise<never>(() => undefined)] })

    expect(main().queryByText(/Assigned leads|None/)).toBeNull()
    expect(loadsLeads("NHS Wales App")).toBe(true)
    expect(loadsLeads("Pathology results")).toBe(true)
  })
})

describe("When the two reads disagree about the reader (STY-170 S4, D22)", () => {
  it("reads both again once, across every card that disagrees, then names the leads as read", async () => {
    const { listRoadmaps, listAssignments } = await renderList({
      // Either way: the reader left out of a roadmap they may edit, and named on one
      // they may only read. Still so after the check, and not checked again.
      answers: [leads([CARYS], [YOU, RHYS])],
    })

    expect(
      await card("NHS Wales App").findByText("Assigned leads: Carys Evans"),
    ).toBeInTheDocument()
    expect(
      card("Pathology results").getByText("Assigned leads: Rhys Pritchard"),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
    expect(listRoadmaps).toHaveBeenCalledTimes(2)
    expect(main().queryByText(/\(you\)|Alex Lead/)).toBeNull()
    // What the reader may edit stays the roadmaps' read.
    expect(
      card("NHS Wales App").getByText("Assigned to you"),
    ).toBeInTheDocument()
    expect(card("Pathology results").queryByText("Assigned to you")).toBeNull()
    expect(
      main().getByRole("button", { name: "Assigned to you (1)" }),
    ).toBeInTheDocument()
  })

  it("loads only the cards that disagree while they are checked", async () => {
    await renderList({
      answers: [leads([CARYS]), new Promise<never>(() => undefined)],
    })

    expect(
      await card("Pathology results").findByText(
        "Assigned leads: Rhys Pritchard",
      ),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(loadsLeads("NHS Wales App")).toBe(true)
    })
    expect(card("NHS Wales App").queryByText(/Assigned leads/)).toBeNull()
  })

  it("keeps one check under way when a read settles some of the cards before the other answers", async () => {
    let release: () => void = () => undefined
    const held = new Promise<RoadmapAssignments>((resolve) => {
      release = () => {
        resolve(leads([YOU], [RHYS]))
      }
    })
    const { listRoadmaps, listAssignments } = await renderList({
      // Both cards disagree; the roadmaps read again agrees on Pathology results first.
      answers: [leads([CARYS], [YOU, RHYS]), held],
      reread: [APP, { ...RESULTS, canEdit: true, canPublish: true }],
    })
    await waitFor(() => {
      expect(listRoadmaps).toHaveBeenCalledTimes(2)
    })
    await card("Pathology results").findByText(
      "Assigned leads: Alex Lead (you) and Rhys Pritchard",
    )

    release()

    expect(
      await card("NHS Wales App").findByText("Assigned leads: Alex Lead (you)"),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
    expect(listRoadmaps).toHaveBeenCalledTimes(2)
  })

  it("joins the assignments read under way when another card disagrees meanwhile", async () => {
    let release: () => void = () => undefined
    const held = new Promise<RoadmapAssignments>((resolve) => {
      release = () => {
        resolve(leads([YOU], [YOU, RHYS]))
      }
    })
    const { listRoadmaps, listAssignments } = await renderList({
      // The NHS Wales App disagrees; the roadmaps read again lets the reader edit
      // Pathology results too, which the assignments still to answer will name.
      answers: [leads([CARYS], [RHYS]), held],
      reread: [APP, { ...RESULTS, canEdit: true, canPublish: true }],
    })
    await waitFor(() => {
      expect(listRoadmaps).toHaveBeenCalledTimes(3)
    })

    release()

    expect(
      await card("Pathology results").findByText(
        "Assigned leads: Alex Lead (you) and Rhys Pritchard",
      ),
    ).toBeInTheDocument()
    expect(
      card("NHS Wales App").getByText("Assigned leads: Alex Lead (you)"),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
  })

  it("names the reader once a read again agrees", async () => {
    const { listAssignments } = await renderList({
      answers: [leads([CARYS]), leads([YOU, CARYS])],
    })

    expect(
      await card("NHS Wales App").findByText(
        "Assigned leads: Alex Lead (you) and Carys Evans",
      ),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(2)
  })

  it("never checks for an Admin, who edits every roadmap named or not", async () => {
    const { listAssignments } = await renderList({
      permissions: ADMIN,
      listed: [APP, { ...RESULTS, canEdit: true }],
      answers: [leads([CARYS])],
    })

    expect(
      await card("NHS Wales App").findByText("Assigned leads: Carys Evans"),
    ).toBeInTheDocument()
    expect(listAssignments).toHaveBeenCalledTimes(1)
  })
})

describe("Refreshing and failing (STY-170 S4)", () => {
  it("reads both again with Refresh, busy until both answer", async () => {
    let release: () => void = () => undefined
    const held = new Promise<RoadmapAssignments>((resolve) => {
      release = () => {
        resolve(leads([YOU, CARYS]))
      }
    })
    const { user, listRoadmaps, listAssignments } = await renderList({
      answers: [leads([YOU]), held],
    })
    await card("NHS Wales App").findByText("Assigned leads: Alex Lead (you)")

    await user.click(refreshButton())

    await waitFor(() => {
      expect(listRoadmaps).toHaveBeenCalledTimes(2)
    })
    expect(listAssignments).toHaveBeenCalledTimes(2)
    expect(refreshButton()).toHaveAttribute("aria-busy", "true")
    release()
    expect(
      await card("NHS Wales App").findByText(
        "Assigned leads: Alex Lead (you) and Carys Evans",
      ),
    ).toBeInTheDocument()
    expect(refreshButton()).toHaveAttribute("aria-busy", "false")
  })

  it.each([
    ["assignments", "forbidden"],
    ["roadmaps", "not-found"],
  ] as const)(
    "checks the session again when the %s read is refused",
    async (refused, kind) => {
      const { user, authClient, repository } = await renderList({
        answers:
          refused === "assignments" ? [new AppError(kind)] : [leads([YOU])],
      })
      const refreshSession =
        authClient.mode === "api" ? authClient.refreshSession : undefined
      if (refused === "roadmaps") {
        vi.spyOn(repository, "listRoadmaps").mockRejectedValue(
          new AppError(kind),
        )
        await user.click(refreshButton())
      }

      await waitFor(() => {
        expect(refreshSession).toHaveBeenCalled()
      })
    },
  )

  it("says the leads couldn't be read, naming none, while the switch and tags still work", async () => {
    const { user, listAssignments } = await renderList({
      answers: [...FAILED, leads([YOU])],
    })

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't load the assigned leads")
    expect(main().queryByText(/Assigned leads:/)).toBeNull()
    expect(
      card("NHS Wales App").getByText("Assigned to you"),
    ).toBeInTheDocument()

    await user.click(
      main().getByRole("button", { name: "Assigned to you (1)" }),
    )
    expect(main().queryByRole("link", { name: "Pathology results" })).toBeNull()

    await user.click(within(alert).getByRole("button", { name: "Retry" }))
    expect(
      await card("NHS Wales App").findByText("Assigned leads: Alex Lead (you)"),
    ).toBeInTheDocument()
    expect(main().queryByRole("alert")).toBeNull()
    expect(listAssignments).toHaveBeenCalledTimes(4)
  })

  it("says nothing of the leads where no roadmap is listed", async () => {
    await renderList({ listed: [], answers: FAILED })

    expect(await main().findByText("No roadmaps yet")).toBeInTheDocument()
    await waitFor(() => {
      expect(main().getByRole("button", { name: "Refresh" })).toHaveAttribute(
        "aria-busy",
        "false",
      )
    })
    expect(main().queryByText("Couldn't load the assigned leads")).toBeNull()
  })

  it("keeps the leads read before beneath the alert when a refresh of them fails", async () => {
    const { user } = await renderList({
      answers: [leads([YOU, CARYS]), ...FAILED],
    })
    await card("NHS Wales App").findByText(
      "Assigned leads: Alex Lead (you) and Carys Evans",
    )

    await user.click(refreshButton())

    expect(await main().findByRole("alert")).toHaveTextContent(
      "Couldn't load the assigned leads",
    )
    expect(
      card("NHS Wales App").getByText(
        "Assigned leads: Alex Lead (you) and Carys Evans",
      ),
    ).toBeInTheDocument()
  })

  it("shows only the roadmaps' alert when both reads fail", async () => {
    const { user, repository } = await renderList({
      answers: [leads([YOU]), ...FAILED],
    })
    await card("NHS Wales App").findByText("Assigned leads: Alex Lead (you)")
    vi.spyOn(repository, "listRoadmaps").mockRejectedValue(
      new AppError("network"),
    )

    await user.click(refreshButton())

    expect(await main().findByRole("alert")).toHaveTextContent(
      "Couldn't refresh the roadmaps",
    )
    await waitFor(() => {
      expect(refreshButton()).toHaveAttribute("aria-busy", "false")
    })
    expect(main().getAllByRole("alert")).toHaveLength(1)
    expect(main().queryByText("Couldn't load the assigned leads")).toBeNull()
  })

  it("shows only the expired session's alert, keeping the leads read before", async () => {
    const { authClient } = await renderList({ answers: [leads([YOU])] })
    await card("NHS Wales App").findByText("Assigned leads: Alex Lead (you)")

    authClient.setState({
      status: "expired",
      session: createTestApiSession(),
    })

    expect(
      await main().findByText("Your session has expired"),
    ).toBeInTheDocument()
    expect(main().getAllByRole("alert")).toHaveLength(1)
    expect(
      card("NHS Wales App").getByText("Assigned leads: Alex Lead (you)"),
    ).toBeInTheDocument()
  })
})
