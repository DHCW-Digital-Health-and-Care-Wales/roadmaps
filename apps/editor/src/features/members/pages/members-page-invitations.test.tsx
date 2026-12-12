import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { it, expect, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
  GOOGLE_PROVIDER,
  MOCK_PROVIDER,
} from "@/domain/auth/testing/test-api-session"
import type { Invitation, IssuedInvitation } from "@/domain/members/invitation"
import type { MembersRepository } from "@/domain/members/members-repository"
import { findReconnectDialog } from "@/features/auth/testing/reconnect-dialog"
import { holdCall } from "@/features/roadmaps/testing/held-call"
import { expectOpeningFocus } from "@/features/roadmaps/testing/opening-focus"
import { AppError } from "@/lib/errors"
import { renderWithProviders } from "@/test/render-with-providers"

import { membersKeysFor } from "../members-queries"
import {
  createTestManagement,
  createTestMember,
  createTestMembersRepository,
  LEAD_SESSION,
  MANAGER_SESSION,
  ROLES,
} from "../testing/test-members"

const pending: Invitation = {
  id: "one",
  status: "pending",
  roleId: ROLES.viewer.id,
  email: "alun@care.example",
  invitedByKind: "person",
  invitedByDisplayName: "Alex Lead",
  expiresAt: Date.UTC(2026, 11, 20),
}
const expired: Invitation = {
  ...pending,
  id: "two",
  email: "elin@care.example",
  status: "expired",
}
const issued: IssuedInvitation = {
  status: "issued",
  invitation: pending,
  token: "only-this-once",
}
const managed = createTestMember("Bethan", {
  management: createTestManagement({
    emails: ["b@care.example", "  Bethan@CARE.example "],
  }),
})
const keys = membersKeysFor("dhcw")

async function setup(
  overrides: Partial<MembersRepository> = {},
  language: "en" | "cy" = "en",
) {
  const user = userEvent.setup()
  const repository = createTestMembersRepository(
    overrides.listMembers ?? (() => Promise.resolve([managed])),
    {
      listInvitations: () =>
        Promise.resolve([
          pending,
          expired,
          {
            ...pending,
            id: "three",
            email: "platform@care.example",
            invitedByKind: "platform_job",
            invitedByDisplayName: null,
          },
        ]),
      createInvitation: () => Promise.resolve(issued),
      reissueInvitation: () => Promise.resolve(issued),
      ...overrides,
    },
  )
  const rendered = await renderWithProviders({
    path: "/dhcw/members",
    authMode: "api",
    authState: apiConnected(MANAGER_SESSION),
    membersRepositoryFor: () => repository,
    language,
  })
  if (rendered.authClient.mode !== "api") throw new Error("Expected API mode")
  async function open() {
    await user.click(
      await screen.findByRole("button", { name: "Invite a member" }),
    )
    await expectOpeningFocus(() => screen.getByLabelText("Work email address"))
    return screen.getByLabelText("Work email address")
  }
  return {
    ...rendered,
    authClient: rendered.authClient,
    user,
    open,
    repository,
  }
}
const button = (name: string | RegExp) => screen.getByRole("button", { name })
const submit = () => button("Create invitation link")

it("checks the provider domain on submit, warns on a secondary email and still creates the selected role", async () => {
  const createInvitation = vi.fn(() => Promise.resolve(issued))
  const { user, open } = await setup({ createInvitation })
  const input = await open()
  expect(screen.queryByRole("combobox")).toBeNull()
  const roles = await screen.findAllByRole("radio")
  expect(roles[0]).toHaveAccessibleName(/^Product lead/)
  expect(roles[1]).toHaveAccessibleName(/^Viewer/)
  expect(roles[2]).toHaveAccessibleName(/^Admin/)
  expect(roles[0]).toBeChecked()
  await user.type(input, "a@other.example")
  expect(input).toBeValid()
  await user.click(submit())
  expect(input).toBeInvalid()
  expect(createInvitation).not.toHaveBeenCalled()
  await user.clear(input)
  await user.type(input, " BETHAN@care.example ")
  expect(input).toBeValid()
  expect(screen.getByRole("alert")).toHaveTextContent("Bethan already uses")
  await user.click(screen.getByRole("radio", { name: /Viewer/ }))
  await user.click(submit())
  await expectOpeningFocus(() => button("Copy link"))
  expect(createInvitation).toHaveBeenCalledWith({
    email: "bethan@care.example",
    roleId: ROLES.viewer.id,
    provider: "google",
  })
})

it("keeps roles and providers failures inside Invite, retries, then validates the chosen provider", async () => {
  const listRoles = vi
    .fn()
    .mockRejectedValueOnce(new AppError("invalid-response"))
    .mockResolvedValue([{ ...ROLES.productLead, permissions: [] }])
  const { authClient, user, open } = await setup({ listRoles })
  await waitFor(() => {
    expect(listRoles).toHaveBeenCalledOnce()
  })
  expect(screen.queryByText("Couldn't load the roles")).toBeNull()
  const input = await open()
  await user.click(button("Try again"))
  await waitFor(() => {
    expect(submit()).toBeEnabled()
  })
  act(() => {
    authClient.setProviders({ status: "loading" })
  })
  expect(submit()).toBeDisabled()
  act(() => {
    authClient.setProviders({ status: "unavailable" })
  })
  await user.click(button("Try again"))
  expect(authClient.refreshProviders).toHaveBeenCalledOnce()
  act(() => {
    authClient.setProviders({
      status: "loaded",
      providers: [GOOGLE_PROVIDER, MOCK_PROVIDER],
    })
  })
  await user.selectOptions(screen.getByRole("combobox"), "local_mock")
  expect(input).toHaveAccessibleDescription(/\.example/)
  await user.type(input, "a@other.example")
  await user.click(submit())
  await screen.findByText("Invitation created")
})

it.each(["domain", "alreadyPending", "limit", "unconfirmed"] as const)(
  "handles %s without losing the address",
  async (status) => {
    const listInvitations = vi.fn(() => Promise.resolve([]))
    const { user, open } = await setup({
      listInvitations,
      createInvitation: () => Promise.resolve({ status }),
    })
    const input = await open()
    await user.type(input, pending.email)
    await user.click(submit())
    await waitFor(() => {
      expect(listInvitations).toHaveBeenCalledTimes(2)
    })
    expect(input).toHaveValue(pending.email)
    if (status === "domain" || status === "alreadyPending") {
      await waitFor(() => {
        expect(input).toHaveAccessibleDescription(
          status === "domain" ? /allowed/ : /Re-invite/,
        )
      })
      await user.type(input, "x")
      expect(input).toBeInvalid()
      await user.keyboard("{Backspace}")
      expect(input).toBeValid()
    } else
      expect(await screen.findByRole("alert")).toHaveTextContent(
        status === "limit" ? /too many/ : /couldn't confirm/,
      )
  },
)

it("requires confirmation only for a working link, and offers no action on a platform invitation", async () => {
  const reissueInvitation = vi.fn(() =>
    Promise.resolve({ ...issued, token: null }),
  )
  const { user } = await setup({ reissueInvitation })
  expect(
    await screen.findByText(/Issued by a platform administrator/),
  ).toHaveTextContent("Expires 20 December 2026")
  expect(screen.getAllByRole("button", { name: /Re-invite/ })).toHaveLength(2)
  await user.click(button(/Re-invite alun/))
  await expectOpeningFocus(() => button("Cancel"))
  expect(reissueInvitation).not.toHaveBeenCalled()
  await user.click(button("Create new link"))
  expect(
    await screen.findByText(/link can only be shown once/),
  ).toHaveTextContent("Re-invite")
  expect(screen.queryByRole("textbox")).toBeNull()
  expect(reissueInvitation).toHaveBeenCalledWith("one")
  await user.click(button("Done"))
  await user.click(button(/Re-invite elin/))
  await screen.findByText("Invitation created")
  expect(reissueInvitation).toHaveBeenLastCalledWith("two")
})

it.each(["gone", "notPending"] as const)(
  "closes a stale confirmation and refreshes both lists on %s",
  async (status) => {
    const listInvitations = vi.fn(() => Promise.resolve([pending]))
    const { user, repository } = await setup({
      listInvitations,
      reissueInvitation: () =>
        status === "gone"
          ? Promise.reject(new AppError("not-found"))
          : Promise.resolve({ status }),
    })
    await user.click(await screen.findByRole("button", { name: /Re-invite/ }))
    await user.click(
      await screen.findByRole("button", { name: "Create new link" }),
    )
    expect(await screen.findByRole("alert")).toHaveTextContent(
      status === "gone" ? /already gone/ : /no longer pending/,
    )
    expect(screen.queryByRole("alertdialog")).toBeNull()
    await expectOpeningFocus(() => button(/Re-invite alun/))
    expect(repository.reads()).toBe(2)
    expect(listInvitations).toHaveBeenCalledTimes(2)
  },
)

it("shares English by default even in Welsh, and copies the exact Welsh-first preview only when chosen", async () => {
  const { user } = await setup({}, "cy")
  await user.click(
    await screen.findByRole("button", { name: /Ailwahodd elin/ }),
  )
  await expectOpeningFocus(() => button("Copïo'r ddolen"))
  const box = screen.getByRole("checkbox", {
    name: "Dwyieithog (Cymraeg a Saesneg)",
  })
  expect(box).not.toBeChecked()
  const clipboard = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockResolvedValue(undefined)
  await user.click(button("Copïo'r neges"))
  const english = clipboard.mock.calls[0]?.[0]
  expect(english).toMatch(
    /^Hi,[\s\S]+Digital Health and Care Wales[\s\S]+20 December 2026[\s\S]+only-this-once\n\nThanks,\nAlex Lead$/,
  )
  await user.click(box)
  await user.click(button("Copïo'r neges"))
  const bilingual = clipboard.mock.calls[1]?.[0]
  expect(bilingual).toMatch(
    /^Helo,[\s\S]+Iechyd a Gofal Digidol Cymru[\s\S]+20 Rhagfyr 2026[\s\S]+only-this-once\n\nDiolch,\nAlex Lead\n\n---\n\nHi,/,
  )
  expect(bilingual?.split("---\n\n")[1]).toBe(english)
  expect(screen.getByRole("dialog").textContent).toContain(bilingual)
  await user.keyboard("{Escape}")
  await user.click(button(/Ailwahodd elin/))
  expect(await screen.findByRole("checkbox")).not.toBeChecked()
})

it("retains a link over expiry, reconnects to copy, and selects the field if the clipboard refuses", async () => {
  const { user, authClient } = await setup()
  await user.click(
    await screen.findByRole("button", { name: /Re-invite elin/ }),
  )
  await expectOpeningFocus(() => button("Copy link"))
  const clipboard = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockRejectedValue(new Error())
  act(() => {
    authClient.reportUnauthenticated()
  })
  await user.click(button("Copy link"))
  await findReconnectDialog()
  expect(clipboard).not.toHaveBeenCalled()
  act(() => {
    authClient.setState(apiConnected(MANAGER_SESSION))
  })
  await screen.findByText(/Select the text/)
  const field = screen.getByRole<HTMLInputElement>("textbox", {
    name: "One-time invitation link",
  })
  expect(field.value).toContain(issued.token)
  expect(field.selectionEnd).toBe(field.value.length)
  expect(field.selectionStart).toBe(0)
  act(() => {
    authClient.disconnect()
  })
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})

it.each(["roles", "invitations", "members", "write", "session"] as const)(
  "drops management controls and cached lists on %s drift even when the session check cannot update the session",
  async (source) => {
    let refused = false
    const deny = () => Promise.reject(new AppError("forbidden"))
    const { user, authClient, queryClient } = await setup({
      listRoles: () =>
        refused && source === "roles"
          ? deny()
          : Promise.resolve([{ ...ROLES.viewer, permissions: [] }]),
      listInvitations: () =>
        refused && source === "invitations"
          ? deny()
          : Promise.resolve([expired]),
      listMembers: () =>
        Promise.resolve([
          refused && source === "members"
            ? { ...managed, management: null }
            : managed,
        ]),
      reissueInvitation: deny,
    })
    await screen.findByRole("button", { name: /Re-invite/ })
    await waitFor(() => {
      expect(queryClient.getQueryData(keys.roles())).toBeDefined()
    })
    expect(button("Manage Bethan")).toBeVisible()
    refused = true
    if (source === "session")
      act(() => {
        authClient.setState(apiConnected(LEAD_SESSION))
      })
    else if (source === "write") await user.click(button(/Re-invite/))
    else await user.click(button("Refresh"))
    await waitFor(() => {
      expect(queryClient.getQueryState(keys.invitations())).toBeUndefined()
      expect(queryClient.getQueryState(keys.roles())).toBeUndefined()
      if (source !== "session")
        expect(authClient.refreshSession).toHaveBeenCalled()
    })
    const main = within(screen.getByRole("main"))
    expect(main.queryByRole("button", { name: "Invite a member" })).toBeNull()
    expect(
      main.queryByRole("button", { name: /^(Manage|Revoke|Dismiss)/ }),
    ).toBeNull()
    expect(main.queryByText(/b@care/)).toBeNull()
    expect(main.queryByText(/Pending invitations/)).toBeNull()
  },
)

it("replaces a still-loading list with a read after creation", async () => {
  const before = holdCall(() => Promise.resolve([]))
  const listInvitations = vi
    .fn<MembersRepository["listInvitations"]>()
    .mockImplementationOnce(before.held)
    .mockResolvedValue([pending])
  const { user, open } = await setup({ listInvitations })
  const input = await open()
  await user.type(input, pending.email)
  await user.click(submit())
  await expectOpeningFocus(() => button("Copy link"))
  before.release()
  await user.click(button("Done"))
  expect(
    await screen.findByRole("button", { name: /Re-invite alun/ }),
  ).toBeVisible()
})

it("does not carry a shared link to a different person in the same tenant", async () => {
  const { user, authClient } = await setup()
  await user.click(
    await screen.findByRole("button", { name: /Re-invite elin/ }),
  )
  await expectOpeningFocus(() => button("Copy link"))
  act(() => {
    authClient.setState(apiConnected({ ...MANAGER_SESSION, personId: "other" }))
  })
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(document.body.textContent).not.toContain(issued.token)
})

it("forgets the Admin lists even if the session loses permission on another page", async () => {
  const { authClient, router, queryClient } = await setup()
  await screen.findByRole("button", { name: /Re-invite elin/ })
  await act(() => router.navigate({ to: "/account" }))
  expect(screen.queryByRole("button", { name: "Invite a member" })).toBeNull()
  expect(queryClient.getQueryData(keys.invitations())).toBeDefined()
  expect(queryClient.getQueryData(keys.roles())).toBeDefined()
  act(() => {
    authClient.setState(apiConnected(LEAD_SESSION))
  })
  expect(queryClient.getQueryState(keys.invitations())).toBeUndefined()
  expect(queryClient.getQueryState(keys.roles())).toBeUndefined()
  expect(queryClient.getQueryState(keys.list())?.isInvalidated).toBe(true)
})

it("forgets the members data of a tenant the session no longer holds, even on another page", async () => {
  const { authClient, router, queryClient } = await setup()
  await screen.findByRole("button", { name: /Re-invite elin/ })
  await act(() => router.navigate({ to: "/account" }))
  act(() => {
    authClient.setState(apiConnected(createTestApiSession({ memberships: [] })))
  })
  expect(queryClient.getQueryState(keys.invitations())).toBeUndefined()
  expect(queryClient.getQueryState(keys.roles())).toBeUndefined()
  expect(queryClient.getQueryState(keys.list())).toBeUndefined()
})

it("folds No pending invitations into the summary only once the list loads empty", async () => {
  let fails = true
  const { user } = await setup({
    listInvitations: () =>
      fails ? Promise.reject(new AppError("unknown")) : Promise.resolve([]),
  })
  await screen.findByText("Couldn't load pending invitations")
  expect(screen.queryByText(/No pending invitations/)).toBeNull()
  fails = false
  await user.click(button("Try again"))
  await screen.findByText(/No pending invitations/)
  expect(screen.queryByText("Couldn't load pending invitations")).toBeNull()
})

it("stops matching member emails in an open Invite once the session expires", async () => {
  const { user, open, authClient } = await setup()
  const input = await open()
  await user.type(input, "b@care.example")
  expect(screen.getByRole("alert")).toHaveTextContent("Bethan already uses")
  act(() => {
    authClient.reportUnauthenticated()
  })
  expect(screen.queryByText(/already uses/)).toBeNull()
  expect(input).toHaveValue("b@care.example")
})

it("preserves Refresh focus as the first Admin read arrives and access later changes", async () => {
  const loading = holdCall(() => Promise.resolve([managed]))
  const { authClient } = await setup({ listMembers: loading.held })
  const refresh = await screen.findByRole("button", { name: "Refresh" })
  refresh.focus()
  expect(refresh).toHaveFocus()
  loading.release()
  await screen.findByRole("button", { name: "Invite a member" })
  expect(refresh).toHaveFocus()
  act(() => {
    authClient.setState(apiConnected(LEAD_SESSION))
  })
  expect(refresh).toHaveFocus()
})

it("explains an interrupted reissue through expiry and gives current instructions after reconnecting", async () => {
  const { authClient, user } = await setup({
    reissueInvitation: () => Promise.reject(new AppError("unauthenticated")),
  })
  await user.click(
    await screen.findByRole("button", { name: /Re-invite elin/ }),
  )
  await screen.findByText("Sign in again to create the link.")
  expect(screen.getByText(/Manage people in/)).toBeVisible()
  expect(screen.queryByRole("button", { name: /Re-invite/ })).toBeNull()
  act(() => {
    authClient.setState(apiConnected(MANAGER_SESSION))
  })
  await screen.findByRole("button", { name: /Re-invite elin/ })
  expect(screen.queryByText("Sign in again to create the link.")).toBeNull()
})

it("closes Invite and checks access when creation returns not found", async () => {
  const { authClient, open, user, repository } = await setup({
    createInvitation: () => Promise.reject(new AppError("not-found")),
  })
  await user.type(await open(), pending.email)
  await user.click(submit())
  await screen.findByText(/couldn't find your organisation/)
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(repository.reads()).toBe(2)
  expect(authClient.refreshSession).toHaveBeenCalled()
})

it.each(["domain", "providerDisabled"] as const)(
  "explains a %s refusal on the row without referring to the form",
  async (status) => {
    const { user } = await setup({
      reissueInvitation: () => Promise.resolve({ status }),
    })
    await user.click(
      await screen.findByRole("button", { name: /Re-invite elin/ }),
    )
    expect(await screen.findByRole("alert")).toHaveTextContent(/new invitation/)
  },
)
