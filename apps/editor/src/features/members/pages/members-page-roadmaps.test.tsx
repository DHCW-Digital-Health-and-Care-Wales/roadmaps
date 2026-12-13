import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { Permission } from "@/domain/auth/api-session"
import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type {
  Lead,
  RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
import { findReconnectDialog } from "@/features/auth/testing/reconnect-dialog"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import {
  createTestManagement,
  createTestMember,
  createTestMembersRepository,
  ROLES,
} from "../testing/test-members"

// The Members page's `Assigned roadmaps` (STY-182, STY-169 D8, D11): who leads which
// roadmaps, to every member, from the tenant's assignments and roadmaps reads.

const ME = createTestApiSession().personId

const BETHAN = createTestMember("Bethan Hughes", { role: ROLES.admin })
const CARYS = createTestMember("Carys Evans", { personId: ME })
const GARETH = createTestMember("Gareth Davies")
const NIA = createTestMember("Nia Williams")
const HUW = createTestMember("Huw Owen", { role: ROLES.viewer })
const MEMBERS = [BETHAN, CARYS, GARETH, NIA, HUW]

const ROADMAPS = [
  createTestRoadmap("records", "Shared care record"),
  createTestRoadmap("app", "NHS Wales App", {
    title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
  }),
  createTestRoadmap("messaging", "Patient messaging"),
  createTestRoadmap("prescribing", "Electronic prescribing"),
  createTestRoadmap("pathology", "Pathology results"),
]

const lead = ({ personId, displayName }: Member): Lead => ({
  personId,
  displayName,
})

/** `led`'s roadmaps, by roadmap id; Carys, Gareth and Nia may be assigned. */
function assignmentsOf(
  led: readonly (readonly [Member, string])[],
  assignableMembers: readonly Member[] | null = [CARYS, GARETH, NIA],
): RoadmapAssignments {
  return {
    assignments: led.map(([member, roadmapLocation]) => ({
      ...lead(member),
      roadmapLocation,
    })),
    assignableMembers: assignableMembers?.map(lead) ?? null,
  }
}

/** Carys leads all five roadmaps, Gareth one, Nia none. */
const LEADS = assignmentsOf([
  ...ROADMAPS.map(({ id }) => [CARYS, id] as const),
  [GARETH, "app"],
])

const ADMIN: readonly Permission[] = [
  "members:manage",
  "assignments:manage",
  "roadmaps:edit-any",
]
const LEAD: readonly Permission[] = ["roadmaps:edit", "roadmaps:publish"]

/** A session in DHCW, and in Cwm Aur too with `both`, whose role gives `permissions`. */
function sessionWith(
  permissions: readonly Permission[],
  both = false,
): AuthState {
  const session = createTestApiSession()
  const [dhcw] = session.memberships
  if (!dhcw) throw new Error("No DHCW membership")
  const membership = { ...dhcw, permissions }
  return apiConnected({
    ...session,
    memberships: both
      ? [
          membership,
          {
            ...membership,
            tenantId: "a1b2c3d4-0000-4000-8000-000000000009",
            tenantSlug: "cwm-aur",
            name: { en: "Cwm Aur Health Board", cy: "" },
          },
        ]
      : [membership],
  })
}

type AssignmentsAnswer = Parameters<typeof createTestAssignmentsRepository>[0]

interface RenderOptions {
  permissions?: readonly Permission[]
  authState?: AuthState
  assignments?: AssignmentsAnswer
  roadmaps?: () => Promise<Roadmap[]>
  language?: Language
  members?: readonly Member[]
}

async function renderMembers({
  permissions = LEAD,
  authState = sessionWith(permissions),
  assignments = [LEADS],
  roadmaps,
  language,
  members = MEMBERS,
}: RenderOptions = {}) {
  const managed = permissions.includes("members:manage")
  const answer = members.map((member) => ({
    ...member,
    management: managed ? createTestManagement() : null,
  }))
  const membersRepository = createTestMembersRepository(() =>
    Promise.resolve(answer),
  )
  const assignmentsRepository = createTestAssignmentsRepository(assignments)
  const inMemory = createInMemoryRoadmapRepository(ROADMAPS)
  const listRoadmaps = vi.fn(roadmaps ?? (() => inMemory.listRoadmaps()))
  const rendered = await renderWithProviders({
    path: "/dhcw/members",
    authMode: "api",
    authState,
    ...(language && { language }),
    repository: { ...inMemory, listRoadmaps },
    membersRepositoryFor: () => membersRepository,
    assignmentsRepositoryFor: () => assignmentsRepository.repository,
  })
  return { ...rendered, assignmentsRepository, listRoadmaps }
}

function main() {
  return within(screen.getByRole("main"))
}

async function table() {
  return main().findByRole("table", { name: "Members" })
}

/** The `Assigned roadmaps` cell of `name`'s row, once the table shows. */
async function cellOf(name: string) {
  const row = within(await table())
    .getAllByRole("row")
    .find((each) => each.querySelector("th")?.textContent.startsWith(name))
  if (!row) throw new Error(`No row for ${name}`)
  const cell = row.querySelectorAll("td")[1]
  if (!(cell instanceof HTMLElement)) throw new Error(`No cell for ${name}`)
  return cell
}

/** The roadmap links of `name`'s row, by name. */
async function linksOf(name: string) {
  return within(await cellOf(name))
    .queryAllByRole("link")
    .map((link) => link.textContent)
}

describe("MembersPage's assigned roadmaps (STY-182)", () => {
  it("shows an Admin a column of each member's roadmaps before Last sign-in, keeping Actions last", async () => {
    matchMediaQueries(TABLET_WIDTH)
    await renderMembers({ permissions: ADMIN })

    const headers = within(await table())
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent)
    expect(headers).toEqual([
      "Member",
      "Role",
      "Assigned roadmaps",
      "Last sign-in",
      "Actions",
    ])
    expect(await cellOf("Bethan Hughes")).toHaveTextContent(
      "All roadmaps (Admin)",
    )
    await waitFor(async () => {
      expect(await linksOf("Gareth Davies")).toEqual(["NHS Wales App"])
    })
    expect(await cellOf("Nia Williams")).toHaveTextContent(
      "Not leading any roadmaps yet",
    )
    expect(await cellOf("Huw Owen")).toHaveTextContent("Read-only")
  })

  it("shows any other member the column alone beside names and roles, with nothing to assign", async () => {
    matchMediaQueries(TABLET_WIDTH)
    await renderMembers()

    expect(
      within(await table())
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Member", "Role", "Assigned roadmaps"])
    await waitFor(async () => {
      expect(await linksOf("Gareth Davies")).toEqual(["NHS Wales App"])
    })
    expect(await cellOf("Nia Williams")).toHaveTextContent(
      "Not leading any roadmaps yet",
    )
    expect(main().queryByRole("button", { name: /Manage/ })).toBeNull()
  })

  it("names a Viewer's Product Leads as leading none from their roles, as the API doesn't say who may be assigned", async () => {
    matchMediaQueries(TABLET_WIDTH)
    await renderMembers({
      permissions: [],
      assignments: [assignmentsOf([[GARETH, "app"]], null)],
    })

    expect(await cellOf("Nia Williams")).toHaveTextContent(
      "Not leading any roadmaps yet",
    )
    expect(await cellOf("Huw Owen")).toHaveTextContent("Read-only")
    expect(await linksOf("Gareth Davies")).toEqual(["NHS Wales App"])
  })

  it("links each roadmap to its page, by title, the first three until Show all, named for whose they are", async () => {
    matchMediaQueries(TABLET_WIDTH)
    const { router } = await renderMembers()
    const user = userEvent.setup()

    await waitFor(async () => {
      expect(await linksOf("Carys Evans")).toEqual([
        "Electronic prescribing",
        "NHS Wales App",
        "Pathology results",
      ])
    })
    const carys = within(await cellOf("Carys Evans"))
    const showAll = carys.getByRole("button", {
      name: "Show all 5 roadmaps for Carys Evans",
    })
    expect(showAll).toHaveTextContent(/^Show all 5$/)
    expect(showAll).toHaveAttribute("data-slot", "button")
    expect(showAll.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument()
    expect(showAll).not.toHaveAttribute("aria-expanded")

    await user.click(showAll)

    expect(await linksOf("Carys Evans")).toEqual([
      "Electronic prescribing",
      "NHS Wales App",
      "Pathology results",
      "Patient messaging",
      "Shared care record",
    ])
    const showFewer = carys.getByRole("button", {
      name: "Show fewer roadmaps for Carys Evans",
    })
    expect(showFewer).toHaveTextContent(/^Show fewer$/)
    expect(showFewer).toHaveAttribute("data-slot", "button")
    expect(
      showFewer.querySelector('svg[aria-hidden="true"]'),
    ).toBeInTheDocument()
    expect(showFewer).toHaveFocus()

    await user.click(showFewer)
    expect(await linksOf("Carys Evans")).toHaveLength(3)

    await user.click(carys.getByRole("link", { name: "NHS Wales App" }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/dhcw/roadmaps/app")
    })
  })

  it("shows all of a member's roadmaps in both layouts once chosen, but starts again in another organisation", async () => {
    const { router } = await renderMembers({
      authState: sessionWith(LEAD, true),
    })
    const user = userEvent.setup()
    const cards = async () =>
      within(await main().findByRole("list", { name: "Members" }))
    const carysCard = async () => {
      const card = (await cards())
        .getAllByRole("listitem")
        .find((each) => each.textContent.startsWith("Carys Evans"))
      if (!card) throw new Error("No card for Carys Evans")
      return within(card)
    }

    await user.click(
      await (
        await carysCard()
      ).findByRole("button", { name: "Show all 5 roadmaps for Carys Evans" }),
    )
    expect((await carysCard()).getByText("Roadmaps:")).toBeInTheDocument()
    expect((await carysCard()).getAllByRole("link")).toHaveLength(5)

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/members",
        params: { tenantSlug: "cwm-aur" },
      }),
    )

    expect(
      await (
        await carysCard()
      ).findByRole("button", { name: "Show all 5 roadmaps for Carys Evans" }),
    ).toBeInTheDocument()
    expect((await carysCard()).getAllByRole("link")).toHaveLength(3)
  })

  it("marks a roadmap's English title shown in Welsh, and speaks Welsh", async () => {
    matchMediaQueries(TABLET_WIDTH)
    await renderMembers({ language: "cy" })

    const welsh = await main().findByRole("table", { name: "Aelodau" })
    expect(
      within(welsh)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Aelod", "Rôl", "Mapiau trywydd a neilltuwyd"])
    const show = await within(welsh).findByRole("button", {
      name: "Dangos pob un o'r 5: mapiau trywydd Carys Evans",
    })
    expect(show).toHaveTextContent(/^Dangos pob un o'r 5$/)
    const links = within(welsh).getAllByRole("link")
    expect(links.map((link) => link.textContent)).toContain("Ap GIG Cymru")
    expect(
      within(welsh).getByRole("link", { name: "Electronic prescribing" })
        .firstElementChild,
    ).toHaveAttribute("lang", "en")
    expect(within(welsh).getByText("Darllen yn unig")).toBeInTheDocument()
    expect(
      within(welsh).getByText("Ddim yn arwain unrhyw fapiau trywydd eto"),
    ).toBeInTheDocument()
  })

  it("loads each cell but an Admin's while the assignments are read, without holding up the members", async () => {
    matchMediaQueries(TABLET_WIDTH)
    let answer: (value: RoadmapAssignments) => void = () => undefined
    await renderMembers({
      assignments: [
        new Promise<RoadmapAssignments>((resolve) => {
          answer = resolve
        }),
      ],
    })

    expect(await cellOf("Bethan Hughes")).toHaveTextContent(
      "All roadmaps (Admin)",
    )
    for (const name of ["Carys Evans", "Nia Williams", "Huw Owen"]) {
      expect(await cellOf(name)).toHaveTextContent("Loading roadmaps…")
    }

    act(() => {
      answer(LEADS)
    })
    expect(
      await within(await cellOf("Huw Owen")).findByText("Read-only"),
    ).toBeInTheDocument()
  })

  it("says the assigned roadmaps couldn't be loaded, never that a member leads none, and loads them on Try again", async () => {
    matchMediaQueries(TABLET_WIDTH)
    const failed = Array.from(
      { length: 3 },
      () => new AppError("network", { retryable: true }),
    )
    const { assignmentsRepository } = await renderMembers({
      assignments: [...failed, LEADS],
    })
    const user = userEvent.setup()

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't load the assigned roadmaps")
    for (const name of ["Carys Evans", "Nia Williams"]) {
      const cell = await cellOf(name)
      expect(cell).toHaveTextContent("—Not loaded")
      expect(cell).not.toHaveTextContent("Not leading")
    }
    expect(await cellOf("Bethan Hughes")).toHaveTextContent(
      "All roadmaps (Admin)",
    )
    expect(await cellOf("Huw Owen")).toHaveTextContent("Read-only")

    await user.click(within(alert).getByRole("button", { name: "Try again" }))

    await waitFor(async () => {
      expect(await linksOf("Gareth Davies")).toEqual(["NHS Wales App"])
    })
    expect(main().queryByRole("alert")).toBeNull()
    expect(assignmentsRepository.listAssignments).toHaveBeenCalledTimes(4)
  })

  it("says so when the roadmaps couldn't be read, even with the assignments read", async () => {
    matchMediaQueries(TABLET_WIDTH)
    await renderMembers({
      roadmaps: () => Promise.reject(new AppError("unknown")),
    })

    expect(await main().findByRole("alert")).toHaveTextContent(
      "Couldn't load the assigned roadmaps",
    )
    expect(await cellOf("Nia Williams")).toHaveTextContent("—Not loaded")
  })

  it("ends the session on a 401, asking to reconnect rather than saying the roadmaps failed", async () => {
    matchMediaQueries(TABLET_WIDTH)
    await renderMembers({
      assignments: [new AppError("unauthenticated", { status: 401 })],
    })
    const user = userEvent.setup()

    expect(await main().findByRole("alert")).toHaveTextContent(
      "Your session has expiredSign in again to load the latest members.",
    )
    expect(main().queryByText("Couldn't load the assigned roadmaps")).toBeNull()

    await user.click(main().getByRole("button", { name: "Refresh" }))
    expect(await findReconnectDialog()).toBeInTheDocument()
  })

  it("reads the roadmaps again once when the assignments name one they lack, never claiming none meanwhile", async () => {
    matchMediaQueries(TABLET_WIDTH)
    const added = createTestRoadmap("added", "Added roadmap")
    let reads = 0
    let release: () => void = () => undefined
    const { listRoadmaps } = await renderMembers({
      assignments: [
        assignmentsOf([
          [NIA, "added"],
          [GARETH, "unknown"],
        ]),
      ],
      roadmaps: () => {
        reads += 1
        if (reads === 1) return Promise.resolve(ROADMAPS)
        return new Promise((resolve) => {
          release = () => {
            resolve([...ROADMAPS, added])
          }
        })
      },
    })

    await waitFor(() => {
      expect(listRoadmaps).toHaveBeenCalledTimes(2)
    })
    expect(await cellOf("Nia Williams")).toHaveTextContent("Loading roadmaps…")
    expect(await cellOf("Gareth Davies")).toHaveTextContent("Loading roadmaps…")

    act(() => {
      release()
    })
    await waitFor(async () => {
      expect(await linksOf("Nia Williams")).toEqual(["Added roadmap"])
    })
    // Still lacking one, the roadmaps aren't read a third time for the same answer.
    expect(await cellOf("Gareth Davies")).toHaveTextContent("—Not loaded")
    expect(listRoadmaps).toHaveBeenCalledTimes(2)
  })

  it("reads the assignments and roadmaps again on Refresh", async () => {
    matchMediaQueries(TABLET_WIDTH)
    const { assignmentsRepository, listRoadmaps } = await renderMembers()
    const user = userEvent.setup()
    await waitFor(async () => {
      expect(await linksOf("Gareth Davies")).toEqual(["NHS Wales App"])
    })
    const before = {
      assignments: assignmentsRepository.listAssignments.mock.calls.length,
      roadmaps: listRoadmaps.mock.calls.length,
    }

    await user.click(main().getByRole("button", { name: "Refresh" }))

    await waitFor(() => {
      expect(assignmentsRepository.listAssignments).toHaveBeenCalledTimes(
        before.assignments + 1,
      )
    })
    expect(listRoadmaps).toHaveBeenCalledTimes(before.roadmaps + 1)
  })

  it("checks the session again when the API refuses the assignments", async () => {
    matchMediaQueries(TABLET_WIDTH)
    const { authClient } = await renderMembers({
      assignments: [new AppError("forbidden")],
    })
    if (authClient.mode !== "api") throw new Error("Expected an API client")

    await main().findByRole("alert")
    await waitFor(() => {
      expect(authClient.refreshSession).toHaveBeenCalled()
    })
  })
})
