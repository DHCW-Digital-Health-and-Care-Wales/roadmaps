import {
  act,
  type BoundFunctions,
  type queries,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { Permission } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type {
  Lead,
  RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
import { findReconnectDialog } from "@/features/auth/testing/reconnect-dialog"
import { expectOpeningFocus } from "@/features/roadmaps/testing/opening-focus"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"
import { giveRoom } from "@/test/stub-layout"

import {
  createTestManagement,
  createTestMember,
  createTestMembersRepository,
  ROLES,
  ROLES_READ,
} from "../testing/test-members"

// Assigning roadmaps from `Manage member` (STY-169 S2, S3, D6–D11): the actionable cue,
// the family-grouped checklist and its filter, live role changes, the self-demotion
// guard, the direct-unassign question and Save changes' recovery. The write hook's
// own matrix is held by `use-member-write-assignments.test.tsx`.

const ME = createTestApiSession().personId
const ADMIN_PERMISSIONS: readonly Permission[] = [
  "members:manage",
  "assignments:manage",
  "roadmaps:edit-any",
]
const LEAD_PERMISSIONS: readonly Permission[] = ["roadmaps:edit"]
const ADMIN_ROLE = {
  ...ROLES_READ.admin,
  permissions: ADMIN_PERMISSIONS,
}

const BETHAN = createTestMember("Bethan Hughes", {
  personId: ME,
  role: ROLES.admin,
})
const CARYS = createTestMember("Carys Evans")
const NIA = createTestMember("Nia Williams")
const HUW = createTestMember("Huw Owen", { role: ROLES.viewer })
// A second Admin, so the signed-in one's role may change.
const GARETH = createTestMember("Gareth Davies", { role: ROLES.admin })
const MEMBERS = [BETHAN, CARYS, GARETH, NIA, HUW]

const CITIZEN = { en: "Citizen Services", cy: "Gwasanaethau Dinasyddion" }
const RECORDS = { en: "Single Record", cy: "" }
const roadmap = (
  id: string,
  title: string,
  family: typeof CITIZEN | null = null,
): Roadmap => createTestRoadmap(id, title, { itemsLocation: `u-${id}`, family })
const APP = roadmap("app", "NHS Wales App", CITIZEN)
const MESSAGING = roadmap("messaging", "Patient messaging", CITIZEN)
const RECORD = roadmap("record", "Shared care record", RECORDS)
const ROADMAPS = [RECORD, MESSAGING, APP]

const lead = ({ personId, displayName }: Member): Lead => ({
  personId,
  displayName,
})

/** Carys leads the app and messaging; Nia, Carys and Huw's colleagues none. */
function assignmentsOf(
  led: readonly (readonly [Member, Roadmap])[],
  assignableMembers: readonly Member[] | null = [CARYS, NIA],
): RoadmapAssignments {
  return {
    assignments: led.map(([member, each]) => ({
      ...lead(member),
      roadmapLocation: each.itemsLocation,
    })),
    assignableMembers: assignableMembers?.map(lead) ?? null,
  }
}
const LEADS = assignmentsOf([
  [CARYS, APP],
  [CARYS, MESSAGING],
])

type Writes = Partial<
  Pick<RoadmapAssignmentsRepository, "assignLead" | "unassignLead">
>

interface RenderOptions {
  permissions?: readonly Permission[]
  assignments?: Parameters<typeof createTestAssignmentsRepository>[0]
  roadmaps?: readonly Roadmap[]
  writes?: Writes
  members?: Partial<MembersRepository>
  language?: Language
}

async function renderMembers({
  permissions = ADMIN_PERMISSIONS,
  assignments = [LEADS],
  roadmaps = ROADMAPS,
  writes = {},
  members = {},
  language,
}: RenderOptions = {}) {
  matchMediaQueries(TABLET_WIDTH)
  giveRoom(48 * 16)
  const user = userEvent.setup()
  const session = createTestApiSession()
  const authState = apiConnected({
    ...session,
    memberships: session.memberships.map((membership) => ({
      ...membership,
      permissions,
    })),
  })
  const managed = permissions.includes("members:manage")
  const answer = MEMBERS.map((member) => ({
    ...member,
    management: managed ? createTestManagement() : null,
  }))
  const membersRepository = createTestMembersRepository(
    members.listMembers ?? (() => Promise.resolve(answer)),
    {
      listRoles: () =>
        Promise.resolve([
          ADMIN_ROLE,
          ROLES_READ.productLead,
          ROLES_READ.viewer,
        ]),
      ...members,
    },
  )
  const leads = createTestAssignmentsRepository(assignments, writes)
  const rendered = await renderWithProviders({
    path: "/dhcw/members",
    authMode: "api",
    authState,
    ...(language && { language }),
    repository: createInMemoryRoadmapRepository([...roadmaps]),
    membersRepositoryFor: () => membersRepository,
    assignmentsRepositoryFor: () => leads.repository,
  })
  if (rendered.authClient.mode !== "api") throw new Error("Expected API mode")
  return {
    ...rendered,
    authClient: rendered.authClient,
    user,
    leads,
    membersRepository,
  }
}

type Panel = BoundFunctions<typeof queries>

const main = () => within(screen.getByRole("main"))

/** `name`'s row, once the table shows it. */
async function rowOf(name: string) {
  const table = await main().findByRole("table", { name: "Members" })
  const row = within(table)
    .getAllByRole("row")
    .find((each) => each.querySelector("th")?.textContent.startsWith(name))
  if (!row) throw new Error(`No row for ${name}`)
  return row
}

async function openManage(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(
    await main().findByRole("button", { name: `Manage ${name}` }),
  )
  const panel = await screen.findByRole("dialog")
  await waitFor(() => {
    expect(within(panel).getAllByRole("radio")).toHaveLength(3)
  })
  return within(panel)
}

/** The checklist's heading, once its reads have loaded. */
const checklistHeading = (panel: Panel) =>
  panel.findByRole("heading", { name: /^Assigned roadmaps \(/ })

const saveButton = (panel: Panel) =>
  panel.getByRole("button", { name: "Save changes" })

describe("the Members page's cue to assign (STY-169 D8)", () => {
  /** The words are plain for everyone (DEF-083 D2), so the row's bar alone is the cue. */
  async function expectCue(cued: boolean) {
    const row = await rowOf("Nia Williams")
    await within(row).findByText("Not leading any roadmaps yet")
    const name = within(row).getByRole("rowheader")
    if (cued) expect(name).toHaveClass("border-l-4")
    else expect(name).not.toHaveClass("border-l-4")
  }

  it("marks a Product Lead leading nothing yet for a person who may assign roadmaps", async () => {
    await renderMembers()
    await expectCue(true)
  })

  it("marks nobody for a member who may not assign them", async () => {
    await renderMembers({ permissions: LEAD_PERMISSIONS })
    await expectCue(false)
  })

  it("marks nobody in a tenant with no roadmaps", async () => {
    await renderMembers({ roadmaps: [], assignments: [assignmentsOf([])] })
    await expectCue(false)
  })
})

describe("Manage member's roadmaps (STY-169 S2)", () => {
  it("assigns a ticked roadmap from a checklist grouped by family, closing on the saved notice and focusing Manage again (D7, D9)", async () => {
    const { user, leads, membersRepository } = await renderMembers()
    const changeMemberRole = vi.spyOn(membersRepository, "changeMemberRole")
    const panel = await openManage(user, "Nia Williams")

    expect(await checklistHeading(panel)).toHaveTextContent(
      "Assigned roadmaps (0 selected)",
    )
    expect(panel.queryByRole("searchbox")).toBeNull()
    const citizen = panel.getByRole("group", { name: "Citizen Services" })
    expect(
      within(citizen)
        .getAllByRole("checkbox")
        .map((box) => box.closest("label")?.textContent),
    ).toEqual(["NHS Wales App", "Patient messaging"])
    expect(panel.getByRole("group", { name: "Single Record" })).toBeVisible()
    expect(saveButton(panel)).toHaveAttribute("aria-disabled", "true")

    await user.click(panel.getByRole("checkbox", { name: "NHS Wales App" }))
    expect(await checklistHeading(panel)).toHaveTextContent("(1 selected)")
    await user.click(saveButton(panel))

    const notice = await main().findByRole("status")
    expect(notice).toHaveTextContent(
      "Saved Nia Williams's roadmap assignments.",
    )
    expect(leads.assignLead).toHaveBeenCalledWith(APP, NIA.personId)
    expect(leads.unassignLead).not.toHaveBeenCalled()
    expect(changeMemberRole).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Manage Nia Williams" }),
      ).toHaveFocus()
    })
  })

  it("reads the members and assignments again as Manage member opens (D10)", async () => {
    const { user, leads, membersRepository } = await renderMembers()
    await checklistOpened(user)
    const reads = membersRepository.reads()
    const assignmentReads = leads.listAssignments.mock.calls.length

    await user.keyboard("{Escape}")
    await openManage(user, "Carys Evans")

    await waitFor(() => {
      expect(membersRepository.reads()).toBe(reads + 1)
    })
    expect(leads.listAssignments).toHaveBeenCalledTimes(assignmentReads + 1)
  })

  async function checklistOpened(user: ReturnType<typeof userEvent.setup>) {
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)
    return panel
  }

  it("asks before unassigning, naming what it ends, and returns to Save changes on Cancel (D6)", async () => {
    const { user, leads } = await renderMembers()
    const panel = await openManage(user, "Carys Evans")
    await checklistHeading(panel)

    await user.click(panel.getByRole("checkbox", { name: "Patient messaging" }))
    await user.click(saveButton(panel))
    const question = await screen.findByRole("alertdialog", {
      name: "Unassign Carys Evans from Patient messaging?",
    })
    expect(question).toHaveTextContent(
      "They'll lose edit access to this roadmap straight away, and any edits they saved privately on it will be permanently deleted.",
    )
    expect(question).toHaveTextContent(
      "Patient messaging will have no assigned product leads — only admins will be able to edit it until a lead is assigned.",
    )
    await expectOpeningFocus(() => within(question).getByText("Cancel"))
    await user.click(within(question).getByRole("button", { name: "Cancel" }))
    await waitFor(() => {
      expect(saveButton(panel)).toHaveFocus()
    })
    expect(leads.unassignLead).not.toHaveBeenCalled()

    await user.click(saveButton(panel))
    await user.click(
      await screen.findByRole("button", { name: "Unassign and save" }),
    )
    expect(
      await main().findByText("Saved Carys Evans's roadmap assignments."),
    ).toBeVisible()
    expect(leads.unassignLead).toHaveBeenCalledWith(MESSAGING, CARYS.personId)
  })

  it("closes the question, saving nothing, once a read leaves nothing to unassign (D6, D7)", async () => {
    const { user, leads, queryClient } = await renderMembers()
    const panel = await openManage(user, "Carys Evans")
    await checklistHeading(panel)
    await user.click(panel.getByRole("checkbox", { name: "Patient messaging" }))
    await user.click(saveButton(panel))
    const question = await screen.findByRole("alertdialog")
    await expectOpeningFocus(() => within(question).getByText("Cancel"))

    // Another Admin unassigned it meanwhile.
    act(() => {
      queryClient.setQueryData(
        assignmentKeysFor("dhcw"),
        assignmentsOf([[CARYS, APP]]),
      )
    })

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
    })
    await waitFor(() => {
      expect(saveButton(panel)).toHaveFocus()
    })
    expect(saveButton(panel)).toHaveAttribute("aria-disabled", "true")
    expect(leads.unassignLead).not.toHaveBeenCalled()
    expect(screen.queryByText(/Saved Carys Evans/)).toBeNull()
  })

  it("names the first three roadmaps it unassigns and counts the rest", async () => {
    const many = Array.from({ length: 5 }, (_, index) =>
      roadmap(`r${String(index)}`, `Roadmap ${String(index + 1)}`),
    )
    const { user } = await renderMembers({
      roadmaps: many,
      assignments: [
        assignmentsOf([
          ...many.map((each) => [CARYS, each] as const),
          ...many.map((each) => [NIA, each] as const),
        ]),
      ],
    })
    const panel = await openManage(user, "Carys Evans")
    await checklistHeading(panel)
    for (const each of many)
      await user.click(panel.getByRole("checkbox", { name: each.title.en }))
    await user.click(saveButton(panel))

    const question = await screen.findByRole("alertdialog", {
      name: "Unassign Carys Evans from 5 roadmaps?",
    })
    expect(
      within(question)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Roadmap 1", "Roadmap 2", "Roadmap 3"])
    expect(question).toHaveTextContent("and 2 others")
    expect(question).not.toHaveTextContent("no assigned product leads")
  })

  it("filters from eight roadmaps, counting ticked roadmaps the filter hides (D9)", async () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      roadmap(`s${String(index)}`, `Clinical service ${String(index + 1)}`),
    )
    const { user, leads } = await renderMembers({
      roadmaps: [APP, ...many],
    })
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)
    expect(panel.getByText("8 active roadmaps")).toBeVisible()

    await user.click(panel.getByRole("checkbox", { name: "NHS Wales App" }))
    await user.type(
      panel.getByRole("searchbox", { name: "Filter roadmaps" }),
      "service 7",
    )
    expect(panel.getByRole("status")).toHaveTextContent(
      "Showing 1 of 8 roadmaps",
    )
    expect(panel.queryByRole("checkbox", { name: "NHS Wales App" })).toBeNull()
    await user.click(
      panel.getByRole("checkbox", { name: "Clinical service 7" }),
    )
    expect(await checklistHeading(panel)).toHaveTextContent("(2 selected)")

    const filter = panel.getByRole("searchbox", { name: "Filter roadmaps" })
    await user.clear(filter)
    await user.type(filter, "dental")
    expect(
      panel.getByText("No roadmaps match the filter “dental”"),
    ).toBeVisible()
    expect(panel.getByRole("status")).toHaveTextContent(
      "Showing 0 of 8 roadmaps",
    )
    const emptyState = panel
      .getByText("No roadmaps match the filter “dental”")
      .closest("[data-slot=empty]")
    expect(emptyState).not.toBeNull()
    await user.click(
      within(emptyState as HTMLElement).getByRole("button", {
        name: "Clear filter",
      }),
    )
    expect(panel.getByRole("checkbox", { name: "NHS Wales App" })).toBeChecked()

    await user.click(saveButton(panel))
    await main().findByText("Saved Nia Williams's roadmap assignments.")
    expect(leads.assignLead.mock.calls.map(([each]) => each)).toEqual([
      many[6],
      APP,
    ])
  })

  it("finds a roadmap by its name or family in either language, showing the one that matched (STY-317 S2, S3)", async () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      roadmap(`s${String(index)}`, `Clinical service ${String(index + 1)}`),
    )
    const { user } = await renderMembers({
      roadmaps: [
        {
          ...APP,
          title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
          family: { en: "Public services", cy: "Gwasanaethau cyhoeddus" },
        },
        ...many,
      ],
    })
    const panel = await openManage(user, "Nia Williams")
    const filter = panel.getByRole("searchbox", { name: "Filter roadmaps" })

    await user.type(filter, "GIG")
    expect(panel.getAllByRole("checkbox")).toEqual([
      panel.getByRole("checkbox", { name: "NHS Wales App Ap GIG Cymru" }),
    ])
    expect(panel.getByText("Ap GIG Cymru")).toHaveAttribute("lang", "cy")

    await user.clear(filter)
    await user.type(filter, "cyhoeddus")
    const family = panel.getByRole("group", {
      name: "Public services Gwasanaethau cyhoeddus",
    })
    expect(
      within(family).getByRole("checkbox", { name: "NHS Wales App" }),
    ).toBeVisible()
    expect(within(family).getByText("Gwasanaethau cyhoeddus")).toHaveAttribute(
      "lang",
      "cy",
    )
  })

  it("clears the filter by either button or Escape, keeping the panel open", async () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      roadmap(`s${String(index)}`, `Clinical service ${String(index + 1)}`),
    )
    const { user } = await renderMembers({ roadmaps: [APP, ...many] })
    const panel = await openManage(user, "Nia Williams")
    const filter = panel.getByRole("searchbox", { name: "Filter roadmaps" })

    await user.type(filter, "service 7")
    await user.click(panel.getByRole("button", { name: "Clear filter" }))
    expect(filter).toHaveValue("")
    expect(filter).toHaveFocus()

    await user.type(filter, "dental")
    await user.keyboard("{Escape}")
    expect(filter).toHaveValue("")
    expect(filter).toHaveFocus()
    expect(screen.getByRole("dialog", { name: "Nia Williams" })).toBeVisible()

    await user.type(filter, "dental")
    const emptyState = panel
      .getByText("No roadmaps match the filter “dental”")
      .closest("[data-slot=empty]")
    expect(emptyState).not.toBeNull()
    await user.click(
      within(emptyState as HTMLElement).getByRole("button", {
        name: "Clear filter",
      }),
    )
    expect(filter).toHaveValue("")
    expect(filter).toHaveFocus()
  })

  it("lists seven roadmaps whole, with no filter (D9)", async () => {
    const many = Array.from({ length: 6 }, (_, index) =>
      roadmap(`s${String(index)}`, `Clinical service ${String(index + 1)}`),
    )
    const { user } = await renderMembers({ roadmaps: [APP, ...many] })
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)

    expect(panel.getAllByRole("checkbox")).toHaveLength(7)
    expect(panel.queryByRole("searchbox")).toBeNull()
  })

  it("says calmly when the tenant has no roadmap to assign (S3)", async () => {
    const { user } = await renderMembers({
      roadmaps: [],
      assignments: [assignmentsOf([])],
    })
    const panel = await openManage(user, "Nia Williams")

    expect(
      await panel.findByText("There are no roadmaps to assign yet."),
    ).toBeVisible()
    expect(await checklistHeading(panel)).toHaveTextContent("(0 selected)")
  })
})

describe("Manage member's live role changes (STY-169 D3, D10)", () => {
  it("promotes a Viewer and assigns a roadmap in one save, role first", async () => {
    const order: string[] = []
    const { user } = await renderMembers({
      writes: {
        assignLead: () => {
          order.push("assign")
          return Promise.resolve({ status: "assigned" })
        },
      },
      members: {
        changeMemberRole: () => {
          order.push("role")
          return Promise.resolve({
            status: "changed",
            member: { ...HUW, role: ROLES.productLead },
          })
        },
      },
    })
    const panel = await openManage(user, "Huw Owen")
    expect(
      await panel.findByText(
        "Viewers have read-only access to all roadmaps. Change Huw Owen's role to Product lead to assign specific roadmaps.",
      ),
    ).toBeVisible()

    await user.click(panel.getByRole("radio", { name: /^Product lead/ }))
    await user.click(
      panel.getByRole("checkbox", { name: "Shared care record" }),
    )
    // Switching away and back keeps what was ticked.
    await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
    expect(panel.queryByRole("checkbox")).toBeNull()
    await user.click(panel.getByRole("radio", { name: /^Product lead/ }))
    expect(
      panel.getByRole("checkbox", { name: "Shared care record" }),
    ).toBeChecked()
    await user.click(saveButton(panel))

    expect(
      await main().findByText(
        "Huw Owen is now Product lead, and their roadmap assignments are saved.",
      ),
    ).toBeVisible()
    expect(order).toEqual(["role", "assign"])
  })

  it("counts the assignments a role change ends, and sends no assignment write with it", async () => {
    const { user, leads } = await renderMembers({
      members: {
        changeMemberRole: () =>
          Promise.resolve({
            status: "changed",
            member: { ...CARYS, role: ROLES.viewer },
          }),
      },
    })
    const panel = await openManage(user, "Carys Evans")
    await checklistHeading(panel)
    await user.click(
      panel.getByRole("checkbox", { name: "Shared care record" }),
    )

    await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
    expect(
      panel.getByText(
        "Carys Evans's 2 active roadmap assignments will be removed straight away.",
      ),
    ).toBeVisible()
    expect(
      panel.getByText(
        /edits they saved privately on roadmaps they can no longer edit will be permanently deleted/,
      ),
    ).toBeVisible()
    await user.click(panel.getByRole("radio", { name: /^Admin/ }))
    expect(
      panel.getByText(
        "Admins can edit and publish every roadmap without being assigned.",
      ),
    ).toBeVisible()
    expect(
      panel.getByText(
        "Carys Evans will still be able to edit every roadmap, and their edits saved privately won't be deleted.",
      ),
    ).toBeVisible()
    expect(panel.queryByText(/will be permanently deleted/)).toBeNull()
    await user.click(saveButton(panel))

    await main().findByText("Carys Evans is now Admin.")
    expect(leads.assignLead).not.toHaveBeenCalled()
    expect(leads.unassignLead).not.toHaveBeenCalled()
  })

  it("leaves out the assignment line for a member who leads none", async () => {
    const { user } = await renderMembers()
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)

    await user.click(panel.getByRole("radio", { name: /^Viewer/ }))

    expect(panel.queryByText(/active roadmap assignment/)).toBeNull()
    expect(panel.queryByText(/unassigned from their roadmaps/)).toBeNull()
  })

  it("guards the signed-in Admin moving to Product lead: no checklist, and a note (D10)", async () => {
    const { user } = await renderMembers()
    const panel = await openManage(user, "Bethan Hughes")
    expect(
      await panel.findByText(
        "Admins can edit and publish every roadmap without being assigned.",
      ),
    ).toBeVisible()

    await user.click(panel.getByRole("radio", { name: /^Product lead/ }))

    expect(
      panel.getByText(
        "Once you change your role, another admin will need to assign your roadmaps.",
      ),
    ).toBeVisible()
    expect(panel.queryByRole("checkbox")).toBeNull()
  })

  it("tells the signed-in Admin moving to Viewer what a Viewer may do, not to change their own role", async () => {
    const { user } = await renderMembers()
    const panel = await openManage(user, "Bethan Hughes")

    await user.click(panel.getByRole("radio", { name: /^Viewer/ }))

    expect(
      await panel.findByText("Viewers have read-only access to all roadmaps."),
    ).toBeVisible()
    expect(panel.queryByText(/Change Bethan Hughes's role/)).toBeNull()
  })

  it("says a role that leads no roadmaps can't be assigned any, rather than that there are none (D10)", async () => {
    const { user } = await renderMembers({
      members: {
        listRoles: () =>
          Promise.resolve([
            ADMIN_ROLE,
            ROLES_READ.productLead,
            ROLES_READ.viewer,
            {
              id: "role-auditor",
              name: "Auditor",
              systemKey: null,
              permissions: [],
            },
          ]),
      },
    })
    await user.click(
      await main().findByRole("button", { name: "Manage Carys Evans" }),
    )
    const panel = within(await screen.findByRole("dialog"))
    await checklistHeading(panel)

    await user.click(await panel.findByRole("radio", { name: /^Auditor/ }))

    expect(
      panel.getByText("Members with this role can't be assigned roadmaps."),
    ).toBeVisible()
    expect(panel.queryByText("There are no roadmaps to assign yet.")).toBeNull()
  })
})

describe("Manage member's reads and recovery (STY-169 S3, D7, D11)", () => {
  it("loads the checklist, holding Save changes for a role that leads roadmaps until it can", async () => {
    const { user } = await renderMembers({
      assignments: [new Promise<RoadmapAssignments>(() => undefined)],
    })
    const panel = await openManage(user, "Huw Owen")
    expect(panel.getByRole("status")).toHaveTextContent("Loading roadmaps…")

    await user.click(panel.getByRole("radio", { name: /^Product lead/ }))

    expect(saveButton(panel)).toHaveAttribute("aria-disabled", "true")
  })

  it("keeps a failed read inside the panel, still saving a role change", async () => {
    const { user, membersRepository } = await renderMembers({
      assignments: [new AppError("network")],
      members: {
        changeMemberRole: () =>
          Promise.resolve({
            status: "changed",
            member: { ...CARYS, role: ROLES.viewer },
          }),
      },
    })
    const changeMemberRole = vi.spyOn(membersRepository, "changeMemberRole")
    const panel = await openManage(user, "Carys Evans")

    expect(
      await panel.findByText("Couldn't load the assigned roadmaps"),
    ).toBeVisible()
    expect(panel.getByRole("button", { name: "Try again" })).toBeVisible()
    await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
    expect(
      panel.getByText(
        "Carys Evans will be unassigned from their roadmaps straight away.",
      ),
    ).toBeVisible()
    await user.click(saveButton(panel))

    await main().findByText("Carys Evans is now Viewer.")
    expect(changeMemberRole).toHaveBeenCalledOnce()
  })

  it("says a later read failed above the checklist it keeps, ticks and all (D11)", async () => {
    const { user } = await renderMembers({
      assignments: [LEADS, new AppError("network")],
    })
    // The page reads the assignments; opening the panel reads them again, which fails.
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)
    await user.click(panel.getByRole("checkbox", { name: "NHS Wales App" }))

    expect(
      await panel.findByText("Couldn't load the assigned roadmaps"),
    ).toBeVisible()
    expect(panel.getByRole("button", { name: "Try again" })).toBeVisible()
    expect(panel.getByRole("checkbox", { name: "NHS Wales App" })).toBeChecked()
  })

  it("withholds the checklist when the API lists no one to assign, checking the session (D10)", async () => {
    const { user, authClient } = await renderMembers({
      assignments: [assignmentsOf([], null)],
    })
    const panel = await openManage(user, "Nia Williams")

    await waitFor(() => {
      expect(authClient.refreshSession).toHaveBeenCalled()
    })
    expect(panel.queryByRole("checkbox")).toBeNull()
    expect(panel.queryByText(/Assigned roadmaps/)).toBeNull()
  })

  it("keeps the panel open after a partial failure, saying what saved, and retries only what is left (D7)", async () => {
    const assignLead = vi
      .fn<RoadmapAssignmentsRepository["assignLead"]>()
      .mockResolvedValueOnce({ status: "assigned" })
      .mockRejectedValueOnce(new AppError("network"))
      .mockResolvedValue({ status: "assigned" })
    const after = assignmentsOf([
      [CARYS, APP],
      [CARYS, MESSAGING],
      [NIA, APP],
    ])
    let answer: (data: RoadmapAssignments) => void = () => undefined
    const reread = new Promise<RoadmapAssignments>((resolve) => {
      answer = resolve
    })
    const { user, leads } = await renderMembers({
      assignments: [LEADS, LEADS, reread],
      writes: { assignLead },
    })
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)
    await user.click(panel.getByRole("checkbox", { name: "NHS Wales App" }))
    await user.click(panel.getByRole("checkbox", { name: "Patient messaging" }))

    await user.click(saveButton(panel))

    // Until the assignments are read again, the save holds, so no retry can resend.
    await waitFor(() => {
      expect(leads.assignLead).toHaveBeenCalledTimes(2)
    })
    expect(panel.getByRole("button", { name: "Saving…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    expect(panel.queryByText("Not all changes were saved")).toBeNull()
    act(() => {
      answer(after)
    })

    const alert = await panel.findByText("Not all changes were saved")
    const box = alert.closest("[role=alert]") ?? alert.parentElement
    expect(box).toHaveTextContent(
      "We couldn't assign Patient messaging. Try again.",
    )
    expect(box).toHaveTextContent("Assigned: NHS Wales App.")
    expect(screen.getByRole("dialog")).toBeVisible()

    await user.click(saveButton(panel))
    await main().findByText("Saved Nia Williams's roadmap assignments.")
    expect(leads.assignLead.mock.calls.map(([each]) => each)).toEqual([
      APP,
      MESSAGING,
      MESSAGING,
    ])
  })

  it("doesn't say a change went unsaved when nothing confirmed it, though others saved (CHO-143 S1)", async () => {
    const { user } = await renderMembers({
      writes: {
        assignLead: vi
          .fn<RoadmapAssignmentsRepository["assignLead"]>()
          .mockResolvedValueOnce({ status: "assigned" })
          .mockResolvedValue({ status: "unconfirmed" }),
      },
    })
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)
    await user.click(panel.getByRole("checkbox", { name: "NHS Wales App" }))
    await user.click(panel.getByRole("checkbox", { name: "Patient messaging" }))

    await user.click(saveButton(panel))

    const alert = await panel.findByText(/^We couldn't confirm the change to/)
    expect(alert.closest("[role=alert]")).toHaveTextContent(
      "Assigned: NHS Wales App.",
    )
    expect(panel.queryByText("Not all changes were saved")).toBeNull()
  })

  it("holds what saved when the read after a partial failure fails too, so a retry sends only what is left (D7)", async () => {
    const assignLead = vi
      .fn<RoadmapAssignmentsRepository["assignLead"]>()
      .mockResolvedValueOnce({ status: "assigned" })
      .mockRejectedValueOnce(new AppError("network"))
      .mockResolvedValue({ status: "assigned" })
    const { user, leads } = await renderMembers({
      assignments: [LEADS, LEADS, new AppError("network")],
      writes: { assignLead },
    })
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)
    await user.click(panel.getByRole("checkbox", { name: "NHS Wales App" }))
    await user.click(panel.getByRole("checkbox", { name: "Patient messaging" }))

    await user.click(saveButton(panel))
    await panel.findByText("Not all changes were saved")
    expect(panel.getByRole("checkbox", { name: "NHS Wales App" })).toBeChecked()

    await user.click(saveButton(panel))
    await main().findByText("Saved Nia Williams's roadmap assignments.")
    expect(leads.assignLead.mock.calls.map(([each]) => each)).toEqual([
      APP,
      MESSAGING,
      MESSAGING,
    ])
  })

  it("keeps a saved role and the roadmaps ticked when the members read after a failed assignment fails too (D7)", async () => {
    let failing = false
    const answer = MEMBERS.map((member) => ({
      ...member,
      management: createTestManagement(),
    }))
    const { user, leads, membersRepository } = await renderMembers({
      writes: { assignLead: () => Promise.reject(new AppError("network")) },
      members: {
        listMembers: () =>
          failing
            ? Promise.reject(new AppError("network"))
            : Promise.resolve(answer),
        changeMemberRole: () =>
          Promise.resolve({
            status: "changed",
            member: { ...HUW, role: ROLES.productLead },
          }),
      },
    })
    const changeMemberRole = vi.spyOn(membersRepository, "changeMemberRole")
    const panel = await openManage(user, "Huw Owen")
    await user.click(panel.getByRole("radio", { name: /^Product lead/ }))
    await user.click(
      panel.getByRole("checkbox", { name: "Shared care record" }),
    )
    failing = true

    await user.click(saveButton(panel))

    await panel.findByText("Not all changes were saved")
    expect(panel.queryByText(/while this was open/)).toBeNull()
    expect(panel.getByRole("radio", { name: /^Product lead/ })).toBeChecked()
    expect(
      panel.getByRole("checkbox", { name: "Shared care record" }),
    ).toBeChecked()
    await user.click(saveButton(panel))
    await waitFor(() => {
      expect(leads.assignLead).toHaveBeenCalledTimes(2)
    })
    expect(changeMemberRole).toHaveBeenCalledOnce()
  })

  it("keeps the panel and the roadmaps ticked when no answer confirms the role change (D7)", async () => {
    const { user, leads } = await renderMembers({
      members: {
        changeMemberRole: () => Promise.resolve({ status: "unconfirmed" }),
      },
    })
    const panel = await openManage(user, "Huw Owen")
    await user.click(panel.getByRole("radio", { name: /^Product lead/ }))
    await user.click(
      panel.getByRole("checkbox", { name: "Shared care record" }),
    )

    await user.click(saveButton(panel))

    expect(
      await panel.findByText(
        "We couldn't confirm the role change, so no roadmaps were assigned or unassigned. Check the role below before trying again.",
      ),
    ).toBeVisible()
    expect(screen.getByRole("dialog")).toBeVisible()
    expect(panel.getByRole("radio", { name: /^Product lead/ })).toBeChecked()
    expect(
      panel.getByRole("checkbox", { name: "Shared care record" }),
    ).toBeChecked()
    expect(leads.assignLead).not.toHaveBeenCalled()
  })

  it("never sends a saved role again once another Admin has changed it back (D7)", async () => {
    // The members read keeps saying Huw is a Viewer: another Admin changed him back.
    const { user, membersRepository } = await renderMembers({
      writes: { assignLead: () => Promise.reject(new AppError("network")) },
      members: {
        changeMemberRole: () =>
          Promise.resolve({
            status: "changed",
            member: { ...HUW, role: ROLES.productLead },
          }),
      },
    })
    const changeMemberRole = vi.spyOn(membersRepository, "changeMemberRole")
    const panel = await openManage(user, "Huw Owen")
    await user.click(panel.getByRole("radio", { name: /^Product lead/ }))
    await user.click(
      panel.getByRole("checkbox", { name: "Shared care record" }),
    )

    await user.click(saveButton(panel))

    expect(
      await panel.findByText(
        "Huw Owen's role changed to Viewer while this was open. Check your changes before saving.",
      ),
    ).toBeVisible()
    expect(panel.getByRole("radio", { name: /^Viewer/ })).toBeChecked()
    expect(saveButton(panel)).toHaveAttribute("aria-disabled", "true")
    expect(changeMemberRole).toHaveBeenCalledOnce()
  })

  it("moves focus to the notice, not back to Manage, when no answer confirms a role change (STY-113)", async () => {
    const { user } = await renderMembers({
      members: {
        changeMemberRole: () => Promise.resolve({ status: "unconfirmed" }),
      },
    })
    const panel = await openManage(user, "Carys Evans")
    await user.click(panel.getByRole("radio", { name: /^Viewer/ }))

    await user.click(saveButton(panel))

    const notice = await main().findByText(/We couldn't confirm the change/)
    await waitFor(() => {
      expect(document.activeElement?.contains(notice)).toBe(true)
    })
  })

  it("ends the session on a 401 mid-save, keeping the panel open to try again, which asks to sign in (ADR-018)", async () => {
    const { user, authClient } = await renderMembers({
      writes: {
        assignLead: () => Promise.reject(new AppError("unauthenticated")),
      },
    })
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)
    await user.click(panel.getByRole("checkbox", { name: "NHS Wales App" }))

    await user.click(saveButton(panel))

    expect(
      await panel.findByText(
        "Your session ended before we could save the change. Try again.",
      ),
    ).toBeVisible()
    expect(authClient.getSnapshot().status).toBe("expired")
    await user.click(saveButton(panel))
    expect(await findReconnectDialog()).toBeVisible()
  })

  it("blocks every way out while saving", async () => {
    let release: () => void = () => undefined
    const { user } = await renderMembers({
      writes: {
        assignLead: () =>
          new Promise((resolve) => {
            release = () => {
              resolve({ status: "assigned" })
            }
          }),
      },
    })
    const panel = await openManage(user, "Nia Williams")
    await checklistHeading(panel)
    await user.click(panel.getByRole("checkbox", { name: "NHS Wales App" }))
    await user.click(saveButton(panel))

    await user.keyboard("{Escape}")
    expect(screen.getByRole("dialog")).toBeVisible()
    expect(panel.getByRole("button", { name: "Cancel" })).toBeDisabled()
    expect(
      panel.getByRole("button", { name: "Remove member" }),
    ).toHaveAttribute("aria-disabled", "true")
    expect(
      panel.getByRole("checkbox", { name: "NHS Wales App" }),
    ).toHaveAttribute("aria-disabled", "true")
    act(() => {
      release()
    })
    await screen.findByText("Saved Nia Williams's roadmap assignments.")
  })

  it("speaks Welsh, marking an English title (ADR-008)", async () => {
    const { user } = await renderMembers({ language: "cy" })
    await user.click(
      await main().findByRole("button", { name: "Rheoli Nia Williams" }),
    )
    const panel = within(await screen.findByRole("dialog"))

    expect(
      await panel.findByRole("heading", {
        name: "Mapiau trywydd a neilltuwyd (0 wedi'u dewis)",
      }),
    ).toBeVisible()
    expect(
      panel.getByRole("group", { name: "Gwasanaethau Dinasyddion" }),
    ).toBeVisible()
    expect(panel.getByText("NHS Wales App")).toHaveAttribute("lang", "en")
  })
})
