import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Member } from "@/domain/members/member"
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
  LEAD_SESSION,
  MANAGER_SESSION,
  ROLES,
} from "../testing/test-members"

/** The signed-in person: one of the members listed. */
const ME = createTestApiSession().personId

const SIGNED_IN = Date.UTC(2026, 11, 9, 10, 30)

/** DHCW's members, as the API answers a member who may manage members. */
const MANAGED: Member[] = [
  createTestMember("Bethan Hughes", {
    role: ROLES.admin,
    management: createTestManagement({
      emails: ["bethan@example.test", "b.hughes@example.test"],
      lastSignInAt: SIGNED_IN,
    }),
  }),
  createTestMember("Carys Evans", {
    personId: ME,
    management: createTestManagement({
      emails: ["carys@example.test"],
      lastSignInAt: SIGNED_IN,
    }),
  }),
  createTestMember("Huw Owen", {
    role: ROLES.viewer,
    management: createTestManagement({ disabled: true }),
  }),
]

/** The same members, as the API answers anyone else. */
const UNMANAGED = MANAGED.map((member) => ({ ...member, management: null }))

interface RenderOptions {
  authState?: AuthState
  answer?: () => Promise<Member[]>
  language?: Language
}

function renderMembers({
  authState = apiConnected(LEAD_SESSION),
  answer = () => Promise.resolve(UNMANAGED),
  language,
}: RenderOptions = {}) {
  const repository = createTestMembersRepository(answer)
  return renderWithProviders({
    path: "/dhcw/members",
    authMode: "api",
    authState,
    ...(language && { language }),
    membersRepositoryFor: (tenantSlug) =>
      tenantSlug === "dhcw" ? repository : null,
  }).then((rendered) => ({ ...rendered, repository }))
}

function main() {
  return within(screen.getByRole("main"))
}

/** Each row of the members table, cell by cell. */
async function tableRows() {
  const table = await main().findByRole("table", { name: "Members" })
  return within(table)
    .getAllByRole("row")
    .map((row) =>
      [...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
    )
}

describe("MembersPage (STY-178)", () => {
  describe("to a member who may not manage members (S1)", () => {
    it("lists every member's name and role, in the API's order, with the signed-in person marked", async () => {
      matchMediaQueries(TABLET_WIDTH)
      await renderMembers()

      expect(await tableRows()).toEqual([
        ["Member", "Role"],
        ["Bethan Hughes", "Admin"],
        ["Carys Evans (you)", "Product lead"],
        ["Huw Owen", "Viewer"],
      ])
      expect(main().getByText("People in", { exact: false })).toHaveTextContent(
        "People in Digital Health and Care Wales and the roadmaps they lead.",
      )
      expect(
        main().getByText("3 members", { selector: "strong" }).parentElement,
      ).toHaveTextContent("3 members · 1 Admin, 1 Product lead, 1 Viewer")
    })

    it("shows no email, last sign-in or disabled account, even where the API answers them", async () => {
      matchMediaQueries(TABLET_WIDTH)
      await renderMembers({ answer: () => Promise.resolve(MANAGED) })

      expect(await tableRows()).toEqual([
        ["Member", "Role"],
        ["Bethan Hughes", "Admin"],
        ["Carys Evans (you)", "Product lead"],
        ["Huw Owen", "Viewer"],
      ])
      const page = screen.getByRole("main").textContent
      expect(page).not.toMatch(/@|signed in|Account disabled|December/i)
    })

    it("lists them as cards on a phone, names and roles alone", async () => {
      await renderMembers({ answer: () => Promise.resolve(MANAGED) })

      const cards = within(
        await main().findByRole("list", { name: "Members" }),
      ).getAllByRole("listitem")
      expect(cards.map((card) => card.textContent)).toEqual([
        "Bethan HughesAdmin",
        "Carys Evans (you)Product lead",
        "Huw OwenViewer",
      ])
    })
  })

  describe("to a member who may manage members", () => {
    it("adds each member's first email and how many more, a disabled account, the last sign-in's date and Manage (STY-113 D6, D12)", async () => {
      giveRoom(48 * 16)
      await renderMembers({
        authState: apiConnected(MANAGER_SESSION),
        answer: () => Promise.resolve(MANAGED),
      })

      expect(await tableRows()).toEqual([
        ["Member", "Role", "Last sign-in", "Actions"],
        [
          "Bethan Hughesbethan@example.test +1 more",
          "Admin",
          "9 December 2026",
          "Manage Bethan Hughes",
        ],
        [
          "Carys Evans (you)carys@example.test",
          "Product lead",
          "9 December 2026",
          "Manage Carys Evans",
        ],
        [
          "Huw OwenAccount disabled",
          "Viewer",
          "Not signed in yet",
          "Manage Huw Owen",
        ],
      ])
      expect(
        main().getByText("Manage people in", { exact: false }),
      ).toHaveTextContent(
        "Manage people in Digital Health and Care Wales, their roles, invitations and roadmap assignments.",
      )
    })

    it("adds them to the cards where the table has no room, however wide the screen (DEF-083)", async () => {
      matchMediaQueries(TABLET_WIDTH)
      giveRoom(48 * 16 - 1)
      await renderMembers({
        authState: apiConnected(MANAGER_SESSION),
        answer: () => Promise.resolve(MANAGED),
      })

      const cards = within(
        await main().findByRole("list", { name: "Members" }),
      ).getAllByRole("listitem")
      expect(cards.map((card) => card.textContent)).toEqual([
        "Bethan HughesAdminbethan@example.test +1 moreLast signed in 9 December 2026Manage Bethan Hughes",
        "Carys Evans (you)Product leadcarys@example.testLast signed in 9 December 2026Manage Carys Evans",
        "Huw OwenAccount disabledViewerNot signed in yetManage Huw Owen",
      ])
    })

    it("needs more room for the table in Welsh, whose tags are longer (DEF-083)", async () => {
      giveRoom(48 * 16)
      await renderMembers({
        authState: apiConnected(MANAGER_SESSION),
        answer: () => Promise.resolve(MANAGED),
        language: "cy",
      })

      expect(
        await main().findByRole("list", { name: "Aelodau" }),
      ).toBeInTheDocument()
      expect(main().queryByRole("table")).not.toBeInTheDocument()
    })
  })

  describe("loading, failure and the session's end (S5)", () => {
    it("says the members are loading", async () => {
      await renderMembers({ answer: () => new Promise(() => undefined) })

      expect(await main().findByRole("status", { name: "" })).toHaveTextContent(
        "Loading members…",
      )
    })

    it("says the members couldn't be loaded, and loads them on Retry", async () => {
      matchMediaQueries(TABLET_WIDTH)
      let fail = true
      const { repository } = await renderMembers({
        answer: () =>
          fail
            ? Promise.reject(new AppError("unknown", { retryable: true }))
            : Promise.resolve(UNMANAGED),
      })
      const user = userEvent.setup()

      const alert = await main().findByRole("alert")
      expect(alert).toHaveTextContent("Couldn't load the members")
      fail = false
      await user.click(within(alert).getByRole("button", { name: "Retry" }))

      expect(await tableRows()).toHaveLength(4)
      expect(repository.reads()).toBeGreaterThan(1)
    })

    it("keeps the members read before above a failed refresh", async () => {
      matchMediaQueries(TABLET_WIDTH)
      let fail = false
      await renderMembers({
        answer: () =>
          fail
            ? Promise.reject(new AppError("not-found"))
            : Promise.resolve(UNMANAGED),
      })
      const user = userEvent.setup()
      await tableRows()

      fail = true
      await user.click(main().getByRole("button", { name: "Refresh" }))

      expect(await main().findByRole("alert")).toHaveTextContent(
        "Couldn't refresh the members",
      )
      expect(await tableRows()).toHaveLength(4)
    })

    it("keeps the members on screen once the session expires, asking to sign in again", async () => {
      matchMediaQueries(TABLET_WIDTH)
      const { authClient } = await renderMembers()
      await tableRows()

      act(() => {
        authClient.setState({ status: "expired", session: LEAD_SESSION })
      })

      expect(await main().findByRole("alert")).toHaveTextContent(
        "Your session has expiredSign in again to load the latest members.",
      )
      expect(await tableRows()).toHaveLength(4)
    })

    it("asks to sign in again when the session expires before the members are read", async () => {
      await renderMembers({
        answer: () =>
          Promise.reject(new AppError("unauthenticated", { status: 401 })),
      })

      expect(
        await main().findByText("Sign in again to view the members."),
      ).toBeInTheDocument()
      expect(
        main().queryByRole("button", { name: "Refresh" }),
      ).not.toBeInTheDocument()
    })
  })

  it("says there are no members, with no table, when the API lists none", async () => {
    matchMediaQueries(TABLET_WIDTH)
    await renderMembers({ answer: () => Promise.resolve([]) })

    expect(
      await main().findByText("No members", { selector: "strong" }),
    ).toBeInTheDocument()
    expect(main().queryByRole("table")).not.toBeInTheDocument()
    expect(main().queryByRole("list")).not.toBeInTheDocument()
  })

  it("speaks Welsh", async () => {
    matchMediaQueries(TABLET_WIDTH)
    await renderMembers({ language: "cy" })

    const table = await main().findByRole("table", { name: "Aelodau" })
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Aelod", "Rôl"])
    expect(within(table).getByText("(chi)")).toBeInTheDocument()
    expect(
      main().getByText("3 aelod", { selector: "strong" }).parentElement,
    ).toHaveTextContent(
      "3 aelod · 1 Gweinyddwr, 1 Arweinydd cynnyrch, 1 Gwyliwr",
    )
  })

  it("reads the members of the tenant in the address alone", async () => {
    const { repository } = await renderMembers()

    await waitFor(() => {
      expect(repository.reads()).toBe(1)
    })
  })
})
