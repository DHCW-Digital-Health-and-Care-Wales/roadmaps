import { screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { expect, it, vi } from "vitest"

import { refreshAll } from "$app/navigation"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Invitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import { holdCall } from "@/features/roadmaps/testing/held-call"
import { expectOpeningFocus } from "@/features/roadmaps/testing/opening-focus"
import { AppError } from "@/lib/errors"

import { membersKeysFor } from "../members-queries.svelte.ts"
import { renderMembersPage } from "../testing/render-members"
import {
  connectedWith,
  createTestManagement,
  createTestMember,
  createTestMembersRepository,
  MANAGER_SESSION,
  ROLES,
  ROLES_READ,
} from "../testing/test-members"

// Member and invitation changes on the Members page (STY-113 S3): Revoke and Dismiss,
// Manage member with its role warnings and sole-Admin guard, removal, the 1C2 race and
// a self-removal's confirmation. The write hook's own rules are held by
// `use-member-write.test.ts`.

const { admin: ADMIN, productLead: LEAD, viewer: VIEWER } = ROLES_READ
const me = createTestMember("Bethan Hughes", {
  personId: MANAGER_SESSION.personId,
  role: ROLES.admin,
  management: createTestManagement({ emails: ["bethan@care.example"] }),
})
const carys = createTestMember("Carys Evans", {
  management: createTestManagement({
    emails: ["carys@care.example", "c.evans@care.example"],
    lastSignInAt: Date.UTC(2026, 11, 9),
  }),
})
const gareth = createTestMember("Gareth Davies", {
  role: ROLES.admin,
  management: createTestManagement({ emails: ["gareth@care.example"] }),
})
const pending: Invitation = {
  id: "one",
  status: "pending",
  roleId: ROLES.viewer.id,
  email: "alun@care.example",
  invitedByKind: "person",
  invitedByDisplayName: "Bethan Hughes",
  expiresAt: Date.UTC(2026, 11, 20),
}
const expired: Invitation = {
  ...pending,
  id: "two",
  email: "elin@care.example",
  status: "expired",
}
const platform: Invitation = {
  ...pending,
  id: "three",
  email: "platform@care.example",
  invitedByKind: "platform_job",
  invitedByDisplayName: null,
}

async function setup(
  overrides: Partial<MembersRepository> = {},
  members: Member[] = [me, carys],
) {
  const user = userEvent.setup()
  const repository = createTestMembersRepository(
    overrides.listMembers ?? (() => Promise.resolve(members)),
    {
      listRoles: () => Promise.resolve([ADMIN, LEAD, VIEWER]),
      listInvitations: () => Promise.resolve([pending, expired, platform]),
      ...overrides,
    },
  )
  const rendered = renderMembersPage({
    authState: apiConnected(MANAGER_SESSION),
    membersRepositoryFor: () => repository,
  })
  if (rendered.authClient.mode !== "api") throw new Error("Expected API mode")
  await screen.findByRole("heading", { name: /Pending invitations/ })
  return { ...rendered, authClient: rendered.authClient, user, repository }
}
const button = (name: string | RegExp) => screen.getByRole("button", { name })
const main = () => within(screen.getByRole("main"))

async function openManage(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(button(`Manage ${name}`))
  const panel = await screen.findByRole("dialog")
  await waitFor(() => {
    expect(within(panel).getAllByRole("radio")).toHaveLength(3)
  })
  return within(panel)
}

it("revokes a working invitation after a red question, and dismisses an expired one at once (2A3–2A5)", async () => {
  const revokeInvitation = vi.fn(() =>
    Promise.resolve({ status: "revoked" as const }),
  )
  const listInvitations = vi.fn(() =>
    Promise.resolve([pending, expired, platform]),
  )
  const { user } = await setup({ revokeInvitation, listInvitations })
  expect(main().queryByRole("button", { name: /platform@/ })).toBeNull()

  await user.click(button("Revoke alun@care.example"))
  const question = await screen.findByRole("alertdialog", {
    name: "Revoke the invitation for alun@care.example?",
  })
  await expectOpeningFocus(() => within(question).getByText("Cancel"))
  expect(question).toHaveTextContent("will stop working straight away")
  await user.keyboard("{Escape}")
  await expectOpeningFocus(() => button("Revoke alun@care.example"))
  expect(revokeInvitation).not.toHaveBeenCalled()

  await user.click(button("Revoke alun@care.example"))
  await user.click(
    await screen.findByRole("button", { name: "Revoke invitation" }),
  )
  const notice = await main().findByRole("status")
  expect(notice).toHaveTextContent(
    "Revoked the invitation for alun@care.example.",
  )
  await waitFor(() => {
    expect(notice).toHaveFocus()
  })
  expect(revokeInvitation).toHaveBeenCalledWith("one")
  expect(listInvitations).toHaveBeenCalledTimes(2)

  await user.click(button("Dismiss elin@care.example"))
  expect(screen.queryByRole("alertdialog")).toBeNull()
  await waitFor(() => {
    expect(main().getByRole("status")).toHaveTextContent(
      "Dismissed the expired invitation for elin@care.example.",
    )
  })
  expect(revokeInvitation).toHaveBeenLastCalledWith("two")
})

it("shows every email and the role's consequences in Manage member, then changes the role (1B2, D14)", async () => {
  const changeMemberRole = vi.fn(() =>
    Promise.resolve({
      status: "changed" as const,
      member: { ...carys, role: ROLES.viewer },
    }),
  )
  const { user } = await setup({ changeMemberRole })
  const panel = await openManage(user, "Carys Evans")

  expect(panel.getByRole("heading", { name: "Carys Evans" })).toBeVisible()
  expect(panel.getByText("carys@care.example")).toBeVisible()
  expect(panel.getByText("c.evans@care.example")).toBeVisible()
  expect(panel.getByText("Last signed in 9 December 2026")).toBeVisible()
  const radios = panel.getAllByRole("radio")
  expect(radios.map((radio) => radio.getAttribute("value"))).toEqual([
    ROLES.productLead.id,
    ROLES.viewer.id,
    ROLES.admin.id,
  ])
  expect(radios[0]).toBeChecked()
  expect(panel.queryByRole("alert")).toBeNull()

  await user.click(panel.getByRole("radio", { name: /^Admin/ }))
  expect(panel.getByText(/unassigned from their roadmaps/)).toBeVisible()
  expect(panel.queryByText(/can no longer be published/)).toBeNull()
  await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
  expect(panel.getByText(/unassigned from their roadmaps/)).toBeVisible()
  expect(panel.getByText(/can no longer be published/)).toBeVisible()

  await user.click(panel.getByRole("button", { name: "Save changes" }))
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull()
  })
  expect(changeMemberRole).toHaveBeenCalledWith(carys.personId, ROLES.viewer.id)
  expect(main().getByRole("status")).toHaveTextContent(
    "Carys Evans is now Viewer.",
  )
})

it("guards the only enabled Admin's role and removal, with the reason beside them (1C2, D14)", async () => {
  const disabledAdmin = {
    ...gareth,
    management: createTestManagement({ disabled: true }),
  }
  const { user } = await setup({}, [me, carys, disabledAdmin])
  const panel = await openManage(user, "Bethan Hughes")

  const guard = panel.getByText("You're the only Admin").closest("[id]")
  expect(guard).toHaveTextContent(
    "Digital Health and Care Wales must keep at least one Admin.",
  )
  const admin = panel.getByRole("radio", { name: /^Admin/ })
  const viewer = panel.getByRole("radio", { name: /^Viewer/ })
  expect(viewer).toHaveAttribute("aria-disabled", "true")
  expect(
    panel.getByRole("group", { name: "Role" }),
  ).toHaveAccessibleDescription(/must keep at least one Admin/)
  await user.click(viewer)
  expect(admin).toBeChecked()
  const remove = panel.getByRole("button", { name: "Remove member" })
  expect(remove).toHaveAttribute("aria-disabled", "true")
  expect(remove).toHaveAccessibleDescription(/must keep at least one Admin/)
  await user.click(remove)
  expect(screen.queryByRole("alertdialog")).toBeNull()

  // A disabled Admin stays removable (STY-111 D8).
  await user.keyboard("{Escape}")
  const other = await openManage(user, "Gareth Davies")
  expect(other.getByText("Account disabled")).toBeVisible()
  expect(other.getByText(/can't sign in/)).toBeVisible()
  expect(other.getByRole("button", { name: "Remove member" })).toBeEnabled()
})

it("explains a concurrent last-Admin refusal in a centred question (1C2)", async () => {
  const { user } = await setup(
    { changeMemberRole: () => Promise.resolve({ status: "lastAdmin" }) },
    [me, carys, gareth],
  )
  const panel = await openManage(user, "Gareth Davies")
  expect(panel.queryByText(/only Admin/)).toBeNull()
  await user.click(panel.getByRole("radio", { name: /^Product lead/ }))
  expect(panel.getByText(/Pending invitations they sent/)).toBeVisible()
  await user.click(panel.getByRole("button", { name: "Save changes" }))

  const question = await screen.findByRole("alertdialog", {
    name: "The organisation must keep an Admin",
  })
  expect(question).toHaveTextContent(
    "We recommend keeping at least two Admins.",
  )
  await user.click(within(question).getByRole("button", { name: "Close" }))
  await expectOpeningFocus(() => button("Manage Gareth Davies"))
})

it("removes another member after a red question with truthful wording (1B6)", async () => {
  const removeMember = vi.fn(() =>
    Promise.resolve({ status: "removed" as const }),
  )
  const { user } = await setup({ removeMember })
  const panel = await openManage(user, "Carys Evans")
  await user.click(panel.getByRole("button", { name: "Remove member" }))

  const question = await screen.findByRole("alertdialog", {
    name: "Remove Carys Evans from Digital Health and Care Wales?",
  })
  expect(question).toHaveTextContent(
    "any unpublished changes they have on roadmaps can no longer be published",
  )
  await expectOpeningFocus(() => within(question).getByText("Cancel"))
  await user.click(
    within(question).getByRole("button", { name: "Remove member" }),
  )

  await waitFor(() => {
    expect(main().getByRole("status")).toHaveTextContent(
      "Removed Carys Evans from Digital Health and Care Wales.",
    )
  })
  expect(removeMember).toHaveBeenCalledWith(carys.personId)
})

it("asks in the second person before the person leaves, then confirms it calmly once the session drops the tenant (D14)", async () => {
  const removeMember = vi.fn(() =>
    Promise.resolve({ status: "removed" as const }),
  )
  const { user, authClient, heldState } = await setup({ removeMember }, [
    me,
    carys,
    gareth,
  ])
  vi.mocked(authClient.refreshSession).mockImplementation(() => {
    authClient.setState(apiConnected(createTestApiSession({ memberships: [] })))
    return Promise.resolve()
  })
  const panel = await openManage(user, "Bethan Hughes")
  expect(panel.getByText(/Ends your access/)).toBeVisible()
  await user.click(panel.getByRole("button", { name: "Remove member" }))
  const question = await screen.findByRole("alertdialog", {
    name: "Leave Digital Health and Care Wales?",
  })
  expect(question).toHaveTextContent(
    "Your access to Digital Health and Care Wales ends straight away.",
  )
  await user.click(
    within(question).getByRole("button", { name: "Leave organisation" }),
  )

  await waitFor(() => {
    expect(refreshAll).toHaveBeenCalled()
  })
  // SvelteKit's `refreshAll()` re-runs `[tenantSlug]/+layout.ts`, which discards the removed tenant.
  flushSync(() => {
    heldState.discard("tenant-removed", "dhcw")
  })

  // A confirmation of the person's own act, announced politely.
  const left = await screen.findByText(
    "You left Digital Health and Care Wales.",
  )
  expect(left.closest("[role]")).toHaveAttribute("role", "status")
  expect(screen.queryByText(/no longer a member/)).toBeNull()
})

it("moves focus to the notice after the person demotes themselves, with the Admin controls gone (D15)", async () => {
  const { user, authClient } = await setup(
    {
      changeMemberRole: () =>
        Promise.resolve({
          status: "changed" as const,
          member: { ...me, role: ROLES.viewer, management: null },
        }),
    },
    [me, carys, gareth],
  )
  vi.mocked(authClient.refreshSession).mockImplementation(() => {
    authClient.setState(
      apiConnected(
        createTestApiSession({
          memberships: MANAGER_SESSION.memberships.map((membership) => ({
            ...membership,
            role: ROLES.viewer,
            permissions: [],
          })),
        }),
      ),
    )
    return Promise.resolve()
  })
  const panel = await openManage(user, "Bethan Hughes")
  await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
  await user.click(panel.getByRole("button", { name: "Save changes" }))

  const notice = await main().findByText("Your role is now Viewer.")
  await waitFor(() => {
    expect(notice.closest("[tabindex]")).toHaveFocus()
  })
  expect(main().queryByRole("button", { name: /^Manage/ })).toBeNull()
})

it("resets the role chosen in an open panel, saying so, when another Admin changes the member's role (STY-169 D7)", async () => {
  const { user, queryClient } = await setup()
  const panel = await openManage(user, "Carys Evans")
  await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
  expect(panel.getByRole("button", { name: "Save changes" })).toBeEnabled()

  queryClient.setQueryData<Member[]>(membersKeysFor("dhcw").list(), [
    me,
    { ...carys, role: ROLES.admin },
  ])
  flushSync()

  expect(
    await panel.findByText(
      "Carys Evans's role changed to Admin while this was open. Check your changes before saving.",
    ),
  ).toBeVisible()
  expect(panel.getByRole("radio", { name: /^Admin/ })).toBeChecked()
  expect(panel.getByRole("button", { name: "Save changes" })).toHaveAttribute(
    "aria-disabled",
    "true",
  )
})

it("hides a member's emails in Manage member and closes Revoke once the session expires (STY-178)", async () => {
  const { user, authClient } = await setup()
  const panel = await openManage(user, "Carys Evans")
  expect(panel.getByText("carys@care.example")).toBeVisible()

  authClient.setState({ status: "expired", session: MANAGER_SESSION })
  flushSync()

  await waitFor(() => {
    expect(panel.queryByText("carys@care.example")).toBeNull()
  })
  expect(panel.queryByText(/Last signed in/)).toBeNull()
  await user.keyboard("{Escape}")
  authClient.setState(apiConnected(MANAGER_SESSION))
  flushSync()
  await user.click(button("Revoke alun@care.example"))
  await screen.findByRole("alertdialog")
  authClient.setState({ status: "expired", session: MANAGER_SESSION })
  flushSync()
  await waitFor(() => {
    expect(screen.queryByText(/alun@care.example/)).toBeNull()
  })
})

it("keeps a roles failure inside Manage member, leaving removal usable (D16)", async () => {
  const removeMember = vi.fn(() =>
    Promise.resolve({ status: "removed" as const }),
  )
  const { user } = await setup({
    listRoles: () => Promise.reject(new AppError("invalid-response")),
    removeMember,
  })
  expect(main().queryByText("Couldn't load the roles")).toBeNull()
  await user.click(button("Manage Carys Evans"))
  const panel = within(await screen.findByRole("dialog"))
  expect(await panel.findByText("Couldn't load the roles")).toBeVisible()
  expect(panel.getByRole("button", { name: "Try again" })).toBeVisible()
  await user.click(panel.getByRole("button", { name: "Remove member" }))
  await user.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Remove member",
    }),
  )
  await waitFor(() => {
    expect(removeMember).toHaveBeenCalledOnce()
  })
})

it("closes the panel with a calm warning when the member has already gone (D15)", async () => {
  const listMembers = vi
    .fn()
    .mockResolvedValueOnce([me, carys])
    .mockResolvedValue([me])
  const { user } = await setup({
    listMembers,
    changeMemberRole: () => Promise.reject(new AppError("not-found")),
  })
  const panel = await openManage(user, "Carys Evans")
  await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
  await user.click(panel.getByRole("button", { name: "Save changes" }))

  const notice = await main().findByRole("alert")
  expect(notice).toHaveTextContent(
    "Carys Evans is no longer a member of Digital Health and Care Wales.",
  )
  expect(screen.queryByRole("dialog")).toBeNull()
  await waitFor(() => {
    expect(main().queryByText("Carys Evans")).toBeNull()
  })
})

it("keeps the panel open to try again when a role change fails", async () => {
  const changeMemberRole = vi
    .fn()
    .mockRejectedValueOnce(new AppError("unknown"))
    .mockResolvedValue({ status: "changed", member: carys })
  const { user } = await setup({ changeMemberRole })
  const panel = await openManage(user, "Carys Evans")
  await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
  await user.click(panel.getByRole("button", { name: "Save changes" }))
  expect(
    await panel.findByText("We couldn't change the role. Try again."),
  ).toBeVisible()
  await user.click(panel.getByRole("button", { name: "Save changes" }))
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull()
  })
  expect(changeMemberRole).toHaveBeenCalledTimes(2)
})

it("ends the session on a write's 401, hiding the member's emails in the open panel (ADR-018)", async () => {
  const { user } = await setup({
    changeMemberRole: () => Promise.reject(new AppError("unauthenticated")),
  })
  const panel = await openManage(user, "Carys Evans")
  await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
  await user.click(panel.getByRole("button", { name: "Save changes" }))

  expect(
    await panel.findByText(
      "Your session ended before we could save the change. Try again.",
    ),
  ).toBeVisible()
  expect(panel.queryByText("carys@care.example")).toBeNull()
})

it("leaves a panel opened since alone when an earlier change answers late", async () => {
  const pending = holdCall(() =>
    Promise.resolve({ status: "changed" as const, member: carys }),
  )
  const { user, authClient } = await setup({ changeMemberRole: pending.held }, [
    me,
    carys,
    gareth,
  ])
  const panel = await openManage(user, "Carys Evans")
  await user.click(panel.getByRole("radio", { name: /^Viewer/ }))
  await user.click(panel.getByRole("button", { name: "Save changes" }))
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  // Permission goes, closing the panel, and comes back.
  authClient.setState(connectedWith([]))
  flushSync()
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull()
  })
  authClient.setState(apiConnected(MANAGER_SESSION))
  flushSync()
  const other = await openManage(user, "Gareth Davies")

  pending.release()
  // The page says it, behind the modal panel.
  expect(
    await screen.findByText("Carys Evans is now Viewer."),
  ).toBeInTheDocument()
  expect(other.getByRole("heading", { name: "Gareth Davies" })).toBeVisible()
  expect(screen.getByRole("dialog")).toBeInTheDocument()
})

it("doesn't move focus back to a notice shown again on reconnect", async () => {
  const { user, authClient } = await setup({
    revokeInvitation: () => Promise.resolve({ status: "revoked" as const }),
  })
  await user.click(button("Revoke alun@care.example"))
  await user.click(
    await screen.findByRole("button", { name: "Revoke invitation" }),
  )
  const notice = await main().findByRole("status")
  await waitFor(() => {
    expect(notice).toHaveFocus()
  })
  const refresh = button("Refresh")
  refresh.focus()

  authClient.setState({ status: "expired", session: MANAGER_SESSION })
  flushSync()
  await waitFor(() => {
    expect(main().queryByText(/Revoked the invitation/)).toBeNull()
  })
  authClient.setState(apiConnected(MANAGER_SESSION))
  flushSync()

  expect(await main().findByText(/Revoked the invitation/)).toBeVisible()
  expect(refresh).toHaveFocus()
})
