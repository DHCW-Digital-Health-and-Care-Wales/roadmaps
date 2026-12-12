import { onlineManager } from "@tanstack/react-query"
import { act, waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import type { Permission } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Invitation, MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import { holdCall } from "@/features/roadmaps/testing/held-call"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { membersKeysFor } from "./members-queries"
import {
  createTestManagement,
  createTestMember,
  createTestMembersRepository,
  MANAGER_SESSION,
  ROLES,
} from "./testing/test-members"
import { useMemberWrite, type MemberChange } from "./use-member-write"

const keys = membersKeysFor("dhcw")
const roadmaps = roadmapKeysFor("dhcw")
const tenant = firstMembership()
function firstMembership() {
  const membership = MANAGER_SESSION.memberships[0]
  if (!membership) throw new Error("Expected a tenant")
  return membership
}
const admin: MemberRole = {
  ...ROLES.admin,
  permissions: ["members:manage", "roadmaps:edit-any"],
}
const viewer: MemberRole = { ...ROLES.viewer, permissions: [] }
const lead: MemberRole = {
  ...ROLES.productLead,
  permissions: ["roadmaps:edit"],
}
const me = createTestMember("Bethan", {
  personId: MANAGER_SESSION.personId,
  role: ROLES.admin,
  management: createTestManagement({ emails: ["b@care.example"] }),
})
const carys = createTestMember("Carys", {
  management: createTestManagement({ emails: ["c@care.example"] }),
})
const invitation: Invitation = {
  id: "one",
  email: "alun@care.example",
  roleId: ROLES.viewer.id,
  invitedByKind: "person",
  invitedByDisplayName: "Bethan",
  status: "pending",
  expiresAt: 1,
}

/** A session holding DHCW with `permissions`, or no tenant at all. */
function sessionWith(permissions: readonly Permission[] | null) {
  return apiConnected(
    createTestApiSession({
      memberships:
        permissions === null
          ? []
          : MANAGER_SESSION.memberships.map((membership) => ({
              ...membership,
              permissions,
            })),
    }),
  )
}

function setup(overrides: Partial<MembersRepository> = {}) {
  const repository = createTestMembersRepository(
    () => Promise.resolve([me, carys]),
    overrides,
  )
  const rendered = renderHookWithProviders(() => useMemberWrite(tenant, true), {
    scope: () => "dhcw",
    authMode: "api",
    authState: apiConnected(MANAGER_SESSION),
    membersRepositoryFor: () => repository,
  })
  const { authClient, queryClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected API mode")
  // What the page has read: the directory, the Admin lists and a roadmap.
  queryClient.setQueryData(keys.list(), [me, carys])
  queryClient.setQueryData(keys.roles(), [admin, lead, viewer])
  queryClient.setQueryData(keys.invitations(), [invitation])
  queryClient.setQueryData(roadmaps.list(), [])
  queryClient.setQueryData(roadmaps.items("producta"), [])
  async function submit(change: MemberChange) {
    act(() => {
      rendered.result.current.submit(change)
    })
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0)
    })
  }
  const cached = (queryKey: readonly unknown[]) =>
    queryClient.getQueryCache().find({ queryKey, exact: true })
  return { ...rendered, authClient, submit, cached }
}

const demoteMe: MemberChange = {
  kind: "role",
  member: me,
  role: viewer,
  from: admin,
}
const removeMe: MemberChange = { kind: "remove", member: me }

it("checks the session before forgetting the Admin lists after a self-demotion, and reads only the roadmap list again (D15)", async () => {
  const { authClient, submit, cached, result } = setup({
    changeMemberRole: () =>
      Promise.resolve({
        status: "changed",
        member: { ...me, role: ROLES.viewer, management: null },
      }),
  })
  const listsAtCheck: unknown[] = []
  vi.mocked(authClient.refreshSession).mockImplementation(() => {
    listsAtCheck.push(cached(keys.roles()), cached(keys.invitations()))
    authClient.setState(sessionWith([]))
    return Promise.resolve()
  })

  await submit(demoteMe)

  // The first check, before anything is forgotten.
  expect(listsAtCheck.slice(0, 2).every(Boolean)).toBe(true)
  expect(cached(keys.roles())).toBeUndefined()
  expect(cached(keys.invitations())).toBeUndefined()
  expect(cached(roadmaps.list())?.state.isInvalidated).toBe(true)
  expect(cached(roadmaps.items("producta"))?.state.isInvalidated).toBe(false)
  expect(result.current.notice).toEqual({
    kind: "roleChanged",
    name: "Bethan",
    role: viewer,
    self: true,
  })
})

it("forgets the Admin lists and redacts the directory after a self-demotion even when the session check fails (D15)", async () => {
  const { queryClient, submit, cached } = setup({
    changeMemberRole: () =>
      Promise.resolve({
        status: "changed",
        member: { ...me, role: ROLES.viewer, management: null },
      }),
  })

  await submit(demoteMe)

  expect(cached(keys.roles())).toBeUndefined()
  expect(cached(keys.invitations())).toBeUndefined()
  expect(
    queryClient
      .getQueryData<Member[]>(keys.list())
      ?.map((member) => member.management),
  ).toEqual([null, null])
})

it("confirms leaving once the session drops the tenant after a self-removal (D14)", async () => {
  const { authClient, heldState, submit, result } = setup({
    removeMember: () => Promise.resolve({ status: "removed" }),
  })
  vi.mocked(authClient.refreshSession).mockImplementation(() => {
    authClient.setState(sessionWith(null))
    return Promise.resolve()
  })

  await submit(removeMe)
  // The route guard lets the tenant go once the session no longer lists it.
  heldState.discard("tenant-removed", "dhcw")

  expect(heldState.getSnapshot().notice).toEqual({
    reason: "tenant-left",
    organisation: tenant.name,
    changesDiscarded: false,
  })
  expect(result.current.notice).toBeNull()
})

it("reads the lists again and asks for a refresh when the session check after a self-removal fails (D15)", async () => {
  const { heldState, submit, result, cached } = setup({
    removeMember: () => Promise.resolve({ status: "removed" }),
  })

  await submit(removeMe)

  expect(result.current.notice).toEqual({ kind: "refresh" })
  expect(cached(keys.list())?.state.isInvalidated).toBe(true)
  expect(cached(keys.invitations())?.state.isInvalidated).toBe(true)
  heldState.discard("tenant-removed", "dhcw")
  expect(heldState.getSnapshot().notice).toMatchObject({
    reason: "tenant-removed",
  })
})

it.each(["not-found", "forbidden"] as const)(
  "completes a self-removal refused as %s once the session shows it landed (D8, D20)",
  async (kind) => {
    const { authClient, submit, result } = setup({
      removeMember: () => Promise.reject(new AppError(kind)),
    })
    vi.mocked(authClient.refreshSession).mockImplementation(() => {
      authClient.setState(sessionWith(null))
      return Promise.resolve()
    })

    await submit(removeMe)

    expect(result.current.problem).toBeUndefined()
    expect(result.current.notice).toBeNull()
  },
)

it.each(["not-found", "forbidden"] as const)(
  "completes a self-demotion refused as %s once the session shows the new role (D8, D20)",
  async (kind) => {
    const { authClient, submit, result, cached } = setup({
      changeMemberRole: () => Promise.reject(new AppError(kind)),
    })
    vi.mocked(authClient.refreshSession).mockImplementation(() => {
      const session = createTestApiSession({
        memberships: MANAGER_SESSION.memberships.map((membership) => ({
          ...membership,
          role: ROLES.viewer,
          permissions: [],
        })),
      })
      authClient.setState(apiConnected(session))
      return Promise.resolve()
    })

    await submit(demoteMe)

    expect(result.current.problem).toBeUndefined()
    expect(result.current.notice).toMatchObject({ kind: "roleChanged" })
    expect(cached(keys.roles())).toBeUndefined()
  },
)

it("says another member has gone and reads both lists again on a not-found (D15)", async () => {
  const { submit, result, cached } = setup({
    removeMember: () => Promise.reject(new AppError("not-found")),
  })

  await submit({ kind: "remove", member: carys })

  expect(result.current.notice).toEqual({ kind: "memberGone", name: "Carys" })
  expect(cached(keys.list())?.state.isInvalidated).toBe(true)
  expect(cached(keys.invitations())?.state.isInvalidated).toBe(true)
})

it("forgets the Admin lists on a write refused for permission, demoted by another Admin (D15)", async () => {
  const { authClient, submit, cached, queryClient } = setup({
    revokeInvitation: () => Promise.reject(new AppError("forbidden")),
  })

  await submit({ kind: "revoke", invitation })

  expect(cached(keys.roles())).toBeUndefined()
  expect(cached(keys.invitations())).toBeUndefined()
  expect(
    queryClient
      .getQueryData<Member[]>(keys.list())
      ?.every((member) => member.management === null),
  ).toBe(true)
  // Mounted nowhere, the redacted directory checks the session itself.
  expect(authClient.refreshSession).toHaveBeenCalled()
})

it.each([
  ["lastAdmin", "lastAdmin", keys.list()],
  ["roleMissing", "roleMissing", keys.roles()],
] as const)(
  "keeps the panel open on %s and reads what changed again",
  async (status, problem, queryKey) => {
    const { submit, result, cached } = setup({
      changeMemberRole: () => Promise.resolve({ status }),
    })

    await submit({ kind: "role", member: carys, role: viewer, from: lead })

    expect(result.current.problem).toBe(problem)
    expect(result.current.notice).toBeNull()
    expect(cached(queryKey)?.state.isInvalidated).toBe(true)
  },
)

it("reads the invitations again after demoting another member off members:manage (STY-111 D10)", async () => {
  const promoted = { ...carys, role: ROLES.admin }
  const { submit, cached } = setup({
    changeMemberRole: () =>
      Promise.resolve({ status: "changed", member: carys }),
  })

  await submit({ kind: "role", member: promoted, role: lead, from: admin })

  expect(cached(keys.list())?.state.isInvalidated).toBe(true)
  expect(cached(keys.invitations())?.state.isInvalidated).toBe(true)
})

it("warns of an unconfirmed revoke and reads the invitations again (D11)", async () => {
  const { submit, result, cached } = setup({
    revokeInvitation: () => Promise.resolve({ status: "unconfirmed" }),
  })

  await submit({ kind: "revoke", invitation })

  expect(result.current.notice).toEqual({ kind: "unconfirmed" })
  expect(cached(keys.invitations())?.state.isInvalidated).toBe(true)
})

it("lets the adapter settle a change made offline, keyed by its tenant (D11)", async () => {
  const revokeInvitation = vi.fn(() =>
    Promise.resolve({ status: "unconfirmed" as const }),
  )
  const { submit, result, queryClient } = setup({ revokeInvitation })
  const mutations = vi.spyOn(queryClient.getMutationCache(), "build")
  onlineManager.setOnline(false)
  try {
    await submit({ kind: "revoke", invitation })
  } finally {
    onlineManager.setOnline(true)
  }
  expect(revokeInvitation).toHaveBeenCalledWith("one")
  expect(result.current.notice).toEqual({ kind: "unconfirmed" })
  expect(mutations.mock.calls[0]?.[1]).toMatchObject({
    mutationKey: ["members-write", "dhcw"],
    networkMode: "always",
  })
})

it("leaves the caches and notice alone when the tenant is let go before the answer", async () => {
  const pending = holdCall(() =>
    Promise.resolve({ status: "revoked" as const }),
  )
  const { heldState, queryClient, result } = setup({
    revokeInvitation: pending.held,
  })
  const invalidate = vi.spyOn(queryClient, "invalidateQueries")
  act(() => {
    result.current.submit({ kind: "revoke", invitation })
  })
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  heldState.discard("tenant-removed", "dhcw")
  invalidate.mockClear()
  pending.release()
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0)
  })
  expect(invalidate).not.toHaveBeenCalled()
  expect(result.current.notice).toBeNull()
})
