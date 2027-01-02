import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import type { ApiSession } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Invitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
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
  ROLES_READ,
} from "../testing/test-members"

// A member's own address (STY-327): the Members page goes to them once and marks them, or
// says that nobody there is a member now. Its route and the way through sign-in are
// `app/api-routing.test.tsx`'s; scrolling, the focus ring and a phone's width are
// `tests/e2e/api/linked-person.spec.ts`'s.

const BETHAN = createTestMember("Bethan Hughes", {
  personId: MANAGER_SESSION.personId,
  role: ROLES.admin,
  management: createTestManagement({ emails: ["bethan@example.test"] }),
})
const HUW = createTestMember("Huw Owen", {
  role: ROLES.viewer,
  management: createTestManagement({
    emails: ["huw@example.test"],
    disabled: true,
  }),
})
const NIA = createTestMember("Nia Williams", {
  management: createTestManagement({ emails: ["nia@example.test"] }),
})
const unmanaged = (members: readonly Member[]) =>
  members.map((member) => ({ ...member, management: null }))

const NOTICE = "This link doesn't lead to anyone who is a member now."

const main = () => within(screen.getByRole("main"))
const addressOf = (personId: string) => `/dhcw/members/${personId}`

/** The row of the table, or the card on a phone, that is `name`'s. */
const rowOf = (name: string) =>
  main()
    .getByText(name, { selector: ".font-bold" })
    .closest<HTMLElement>("tr, li")
const marked = () =>
  main()
    .queryAllByText("From your link")
    .map((label) => label.closest("tr, li")?.getAttribute("aria-label"))
const atPerson = (name: string) =>
  waitFor(() => {
    expect(rowOf(name)).toHaveFocus()
  })

interface OpenOptions {
  path?: string
  session?: ApiSession
  /** What each read of the members answers, until changed. */
  answer?: () => Promise<Member[]>
  overrides?: Partial<MembersRepository>
  assignments?: Promise<RoadmapAssignments>
}

async function open({
  path = addressOf(HUW.personId),
  session = LEAD_SESSION,
  answer = () => Promise.resolve(unmanaged([BETHAN, HUW])),
  overrides,
  assignments,
}: OpenOptions = {}) {
  const reads = { answer }
  const repository = createTestMembersRepository(
    () => reads.answer(),
    overrides,
  )
  const leads = assignments && createTestAssignmentsRepository([assignments])
  const rendered = await renderWithProviders({
    path,
    authMode: "api",
    authState: apiConnected(session),
    membersRepositoryFor: () => repository,
    ...(leads && { assignmentsRepositoryFor: () => leads.repository }),
  })
  return {
    ...rendered,
    user: userEvent.setup(),
    repository,
    /** What the reads answer from now on. */
    setAnswer: (next: OpenOptions["answer"] & {}) => {
      reads.answer = next
    },
    goTo: (personId: string) =>
      act(() =>
        rendered.router.navigate({
          to: "/$tenantSlug/members/$personId",
          params: { tenantSlug: "dhcw", personId },
        }),
      ),
  }
}

describe("The address opens the page at the person (S1)", () => {
  it.each([
    ["a Product Lead", LEAD_SESSION],
    [
      "a Viewer",
      createTestApiSession({
        memberships: LEAD_SESSION.memberships.map((membership) => ({
          ...membership,
          role: ROLES.viewer,
          permissions: [],
        })),
      }),
    ],
  ])(
    "focuses and marks them, in words, showing %s their name and role alone",
    async (_, session) => {
      matchMediaQueries(TABLET_WIDTH)
      await open({ session, answer: () => Promise.resolve([BETHAN, HUW]) })

      await atPerson("Huw Owen")
      expect(rowOf("Huw Owen")).toHaveAccessibleName("Huw Owen, from your link")
      expect(marked()).toEqual(["Huw Owen, from your link"])
      expect(rowOf("Huw Owen")).toHaveTextContent(
        /^Huw OwenFrom your linkViewer$/,
      )
    },
  )

  it("shows an Admin what the page already does, once the invitations above have loaded", async () => {
    giveRoom(48 * 16)
    const invitations = deferred<Invitation[]>()
    await open({
      session: MANAGER_SESSION,
      answer: () => Promise.resolve([BETHAN, HUW]),
      overrides: { listInvitations: () => invitations.promise },
    })
    await main().findByText("huw@example.test")
    expect(marked()).toEqual(["Huw Owen, from your link"])
    expect(rowOf("Huw Owen")).not.toHaveFocus()

    await act(async () => {
      invitations.resolve([])
      await invitations.promise
    })

    await atPerson("Huw Owen")
    expect(rowOf("Huw Owen")).toHaveTextContent(
      "Huw OwenAccount disabledFrom your linkhuw@example.testViewerNot signed in yetManage Huw Owen",
    )
  })

  it("goes to their card on a phone, once the roadmaps each member leads have loaded", async () => {
    const assignments = deferred<RoadmapAssignments>()
    await open({ assignments: assignments.promise })
    await main().findByText("From your link")
    expect(rowOf("Huw Owen")).not.toHaveFocus()

    await act(async () => {
      assignments.resolve({ assignments: [], assignableMembers: null })
      await assignments.promise
    })

    await atPerson("Huw Owen")
    expect(rowOf("Huw Owen")?.tagName).toBe("LI")
  })

  it("only marks them for a reader who has already gone to something on the page", async () => {
    const assignments = deferred<RoadmapAssignments>()
    await open({ assignments: assignments.promise })
    await main().findByText("From your link")
    const refresh = main().getByRole("button", { name: "Refresh" })
    act(() => {
      refresh.focus()
    })

    await act(async () => {
      assignments.resolve({ assignments: [], assignableMembers: null })
      await assignments.promise
    })

    await main().findAllByText("Read-only")
    expect(refresh).toHaveFocus()
    expect(marked()).toEqual(["Huw Owen, from your link"])
  })

  it("goes to them once: a Refresh keeps the mark and leaves focus alone", async () => {
    const { user, repository } = await open()
    await atPerson("Huw Owen")
    const before = repository.reads()

    await user.click(main().getByRole("button", { name: "Refresh" }))

    await waitFor(() => {
      expect(repository.reads()).toBeGreaterThan(before)
    })
    expect(rowOf("Huw Owen")).not.toHaveFocus()
    expect(marked()).toEqual(["Huw Owen, from your link"])
  })

  it("goes to another person's address from there, then to the page alone, unmarked", async () => {
    const { goTo, router } = await open()
    await atPerson("Huw Owen")

    await goTo(BETHAN.personId)
    await atPerson("Bethan Hughes")
    expect(marked()).toEqual(["Bethan Hughes, from your link"])

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/members",
        params: { tenantSlug: "dhcw" },
      }),
    )
    await waitFor(() => {
      expect(marked()).toEqual([])
    })
    expect(screen.getByRole("main")).toHaveFocus()
  })
})

describe("Someone who is no longer a member (S3)", () => {
  it.each([
    ["an ID nobody has", "0190f1c2-0000-7000-8000-00000000dead"],
    ["a former member's ID", NIA.personId],
    ["an email address", "nia@example.test"],
    ["markup, encoded", encodeURIComponent("<img src=x onerror=alert(1)>")],
    ["a space", "%20"],
    ["a very long value", "a".repeat(5000)],
    ["a name every object has", "__proto__"],
  ])("says the same for %s, naming nobody", async (_, personId) => {
    await open({ path: addressOf(personId) })

    const notice = (await main().findByText(NOTICE)).closest('[role="status"]')
    expect(notice).toHaveTextContent(new RegExp(`^${NOTICE}$`))
    expect(marked()).toEqual([])
    expect(main().getByText("2 members")).toBeInTheDocument()
  })

  it("says so of someone the page still held, once it has read the members again", async () => {
    const { goTo, setAnswer } = await open({
      answer: () => Promise.resolve(unmanaged([BETHAN, HUW, NIA])),
    })
    await atPerson("Huw Owen")
    setAnswer(() => Promise.resolve(unmanaged([BETHAN, HUW])))

    await goTo(NIA.personId)

    expect(await main().findByText(NOTICE)).toBeInTheDocument()
    expect(main().queryByText("Nia Williams")).not.toBeInTheDocument()
  })

  it("never says so of someone who joined since the page last read the members", async () => {
    const { goTo, setAnswer } = await open()
    await atPerson("Huw Owen")
    const answer = deferred<Member[]>()
    setAnswer(() => answer.promise)

    await goTo(NIA.personId)
    expect(main().getByText("Bethan Hughes")).toBeInTheDocument()
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
    await act(async () => {
      answer.resolve(unmanaged([BETHAN, HUW, NIA]))
      await answer.promise
    })

    await atPerson("Nia Williams")
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it("never says so when the members can't be read, and goes to the person after a Retry", async () => {
    const { user, setAnswer } = await open({
      answer: () =>
        Promise.reject(new AppError("unknown", { retryable: true })),
    })
    const retry = await main().findByRole("button", { name: "Retry" })
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
    setAnswer(() => Promise.resolve(unmanaged([BETHAN, HUW])))

    await user.click(retry)

    await atPerson("Huw Owen")
  })

  it("never says so as the session ends, and goes to the person once they sign in again", async () => {
    const { goTo, setAnswer, authClient } = await open()
    await atPerson("Huw Owen")
    setAnswer(() =>
      Promise.reject(new AppError("unauthenticated", { status: 401 })),
    )

    await goTo(NIA.personId)
    await main().findByText("Sign in again to load the latest members.")
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
    setAnswer(() => Promise.resolve(unmanaged([BETHAN, HUW, NIA])))
    act(() => {
      authClient.setState(apiConnected(LEAD_SESSION))
    })

    await atPerson("Nia Williams")
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it("isn't said of the person an Admin removes from there: their own notice is", async () => {
    let members = [BETHAN, HUW]
    const { user } = await open({
      session: MANAGER_SESSION,
      answer: () => Promise.resolve(members),
      overrides: {
        listRoles: () => Promise.resolve(Object.values(ROLES_READ)),
        removeMember: () => {
          members = [BETHAN]
          return Promise.resolve({ status: "removed" })
        },
      },
    })
    await atPerson("Huw Owen")

    await user.click(main().getByRole("button", { name: "Manage Huw Owen" }))
    const panel = within(await screen.findByRole("dialog"))
    await user.click(
      await panel.findByRole("button", { name: "Remove member" }),
    )
    const question = within(await screen.findByRole("alertdialog"))
    await user.click(question.getByRole("button", { name: "Remove member" }))

    const done = await main().findByText(/Huw Owen/, { selector: "p" })
    await waitFor(() => {
      expect(done.closest('[role="status"]')).toHaveFocus()
    })
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it("can be dismissed", async () => {
    const { user } = await open({ path: addressOf(NIA.personId) })
    await main().findByText(NOTICE)

    await user.click(main().getByRole("button", { name: "Dismiss message" }))

    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
  })
})
