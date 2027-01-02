import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import type { ApiSession } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Invitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { MemberRole } from "@/domain/members/invitation"
import type { MembersRepository } from "@/domain/members/members-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import {
  assignmentsOf,
  createTestAssignmentsRepository,
} from "@/features/assignments/testing/test-assignments"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { deferred, flushMicrotasks } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"
import { giveRoom } from "@/test/stub-layout"

import { membersKeysFor } from "../members-queries"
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
// says that nobody there is a member now. When any address goes to what it names is
// `components/layout/linked-target.test.tsx`'s. Its route and the way through sign-in are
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
const PENDING: Invitation = {
  id: "0190f1c2-0000-7000-8000-000000000001",
  email: "carys@example.test",
  roleId: ROLES.viewer.id,
  invitedByKind: "person",
  invitedByDisplayName: BETHAN.displayName,
  status: "pending",
  expiresAt: Date.UTC(2100, 0, 1),
}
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
  roadmaps?: () => Promise<Roadmap[]>
}

async function open({
  path = addressOf(HUW.personId),
  session = LEAD_SESSION,
  answer = () => Promise.resolve(unmanaged([BETHAN, HUW])),
  overrides,
  assignments,
  roadmaps,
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
    ...(roadmaps && {
      repository: {
        ...createInMemoryRoadmapRepository([]),
        listRoadmaps: roadmaps,
      },
    }),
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

  it("shows an Admin what the page already does, once the invitations above and their roles have loaded", async () => {
    giveRoom(48 * 16)
    const invitations = deferred<Invitation[]>()
    const roles = deferred<MemberRole[]>()
    await open({
      session: MANAGER_SESSION,
      answer: () => Promise.resolve([BETHAN, HUW]),
      overrides: {
        listInvitations: () => invitations.promise,
        listRoles: () => roles.promise,
      },
    })
    await main().findByText("huw@example.test")
    expect(marked()).toEqual(["Huw Owen, from your link"])
    expect(rowOf("Huw Owen")).not.toHaveFocus()

    await act(async () => {
      invitations.resolve([PENDING])
      await invitations.promise
    })
    await main().findByText(PENDING.email, { selector: "strong" })
    expect(rowOf("Huw Owen")).not.toHaveFocus()
    await act(async () => {
      roles.resolve(Object.values(ROLES_READ))
      await roles.promise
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

  it("waits for lists read again too, and for a session that ends meanwhile", async () => {
    const invitations = [deferred<Invitation[]>(), deferred<Invitation[]>()]
    let reads = 0
    const { goTo, queryClient, authClient } = await open({
      session: MANAGER_SESSION,
      answer: () => Promise.resolve([BETHAN, HUW]),
      overrides: {
        listInvitations: () =>
          reads++ === 0
            ? Promise.resolve([])
            : (invitations[reads - 2] ?? deferred<Invitation[]>()).promise,
      },
    })
    await atPerson("Huw Owen")
    await act(() =>
      queryClient.invalidateQueries({
        queryKey: membersKeysFor("dhcw").all,
        refetchType: "none",
      }),
    )

    await goTo(BETHAN.personId)
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(1)
    })
    expect(rowOf("Bethan Hughes")).not.toHaveFocus()
    act(() => {
      invitations[0]?.reject(new AppError("unauthenticated", { status: 401 }))
    })
    await waitFor(() => {
      expect(authClient.getSnapshot().status).toBe("expired")
    })
    expect(rowOf("Bethan Hughes")).not.toHaveFocus()
    act(() => {
      authClient.setState(apiConnected(MANAGER_SESSION))
    })
    act(() => {
      invitations[1]?.resolve([])
    })

    await atPerson("Bethan Hughes")
  })

  it("stays at a person whose row gives way to a card, for a reader just made an Admin", async () => {
    matchMediaQueries(TABLET_WIDTH)
    giveRoom(700)
    const { authClient } = await open({
      answer: () => Promise.resolve([BETHAN, HUW]),
    })
    await atPerson("Huw Owen")
    expect(rowOf("Huw Owen")?.tagName).toBe("TR")

    act(() => {
      authClient.setState(apiConnected(MANAGER_SESSION))
    })

    await main().findByText("huw@example.test")
    expect(rowOf("Huw Owen")?.tagName).toBe("LI")
    await atPerson("Huw Owen")
  })

  it("leaves focus where it fell once the person has gone from the page and come back", async () => {
    const { queryClient, setAnswer } = await open()
    await atPerson("Huw Owen")
    const readAgain = (members: Member[]) => {
      setAnswer(() => Promise.resolve(unmanaged(members)))
      return act(() =>
        queryClient.invalidateQueries({ queryKey: membersKeysFor("dhcw").all }),
      )
    }

    await readAgain([BETHAN])
    await waitFor(() => {
      expect(marked()).toEqual([])
    })
    act(() => {
      screen.getByRole("main").blur()
    })
    await readAgain([BETHAN, HUW])

    await waitFor(() => {
      expect(marked()).toEqual(["Huw Owen, from your link"])
    })
    expect(rowOf("Huw Owen")).not.toHaveFocus()
  })

  it("waits for a roadmap just added, for the members who lead it", async () => {
    const added = createTestRoadmap("added", "Added roadmap")
    const again = deferred<Roadmap[]>()
    const listRoadmaps = vi
      .fn<() => Promise<Roadmap[]>>()
      .mockResolvedValueOnce([])
      .mockReturnValue(again.promise)
    await open({
      roadmaps: listRoadmaps,
      assignments: Promise.resolve(
        assignmentsOf(added, [
          { personId: BETHAN.personId, displayName: BETHAN.displayName },
        ]),
      ),
      answer: () =>
        Promise.resolve(
          unmanaged([{ ...BETHAN, role: ROLES.productLead }, HUW]),
        ),
    })
    await main().findByText("Loading roadmaps…")
    expect(rowOf("Huw Owen")).not.toHaveFocus()

    await act(async () => {
      again.resolve([added])
      await again.promise
    })

    await atPerson("Huw Owen")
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
    ["a former member's ID", NIA.personId],
    ["markup, encoded", encodeURIComponent("<img src=x onerror=alert(1)>")],
  ])("says the same for %s, naming nobody", async (_, personId) => {
    const { user } = await open({ path: addressOf(personId) })

    const notice = (await main().findByText(NOTICE)).closest('[role="status"]')
    expect(notice).toHaveTextContent(new RegExp(`^${NOTICE}$`))
    expect(marked()).toEqual([])
    expect(main().getByText("2 members")).toBeInTheDocument()

    await user.click(main().getByRole("button", { name: "Dismiss message" }))
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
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

  it("never says so of someone who joined, to an Admin demoted before the members are read", async () => {
    const answer = deferred<Member[]>()
    let demoted = false
    const { goTo, setAnswer, queryClient, authClient } = await open({
      session: MANAGER_SESSION,
      answer: () => Promise.resolve([BETHAN, HUW]),
      overrides: {
        listInvitations: () =>
          demoted
            ? Promise.reject(new AppError("forbidden", { status: 403 }))
            : Promise.resolve([]),
      },
    })
    await atPerson("Huw Owen")
    demoted = true
    setAnswer(() => answer.promise)
    await act(() =>
      queryClient.invalidateQueries({
        queryKey: membersKeysFor("dhcw").all,
        refetchType: "none",
      }),
    )

    await goTo(NIA.personId)
    await waitFor(() => {
      expect(main().queryByText("huw@example.test")).not.toBeInTheDocument()
    })
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
    act(() => {
      authClient.setState(apiConnected(LEAD_SESSION))
    })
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

  it("never says so as the session ends, which it asks nothing more of", async () => {
    const { repository, setAnswer, authClient } = await open({
      answer: () =>
        Promise.reject(new AppError("unauthenticated", { status: 401 })),
    })
    await waitFor(() => {
      expect(authClient.getSnapshot().status).toBe("expired")
    })
    await act(() => flushMicrotasks())
    expect(repository.reads()).toBe(1)
    expect(main().queryByText(NOTICE)).not.toBeInTheDocument()
    setAnswer(() => Promise.resolve(unmanaged([BETHAN, HUW])))
    act(() => {
      authClient.setState(apiConnected(LEAD_SESSION))
    })

    await atPerson("Huw Owen")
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
})
