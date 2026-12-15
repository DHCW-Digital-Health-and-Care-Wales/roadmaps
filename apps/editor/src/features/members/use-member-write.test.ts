import { onlineManager, QueryObserver } from "@tanstack/svelte-query"
import { waitFor } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { expect, it, vi } from "vitest"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Invitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import { holdCall } from "@/features/roadmaps/testing/held-call"
import { AppError } from "@/lib/errors"
import { testState } from "@/test/test-effect-root.svelte.ts"

import { membersKeysFor } from "./members-queries.svelte.ts"
import { renderMembersHook } from "./testing/render-members"
import {
  connectedWith,
  createTestManagement,
  createTestMember,
  createTestMembersRepository,
  MANAGER_SESSION,
  ROLES,
  ROLES_READ,
} from "./testing/test-members"
import { useMemberWrite, type MemberChange } from "./use-member-write.svelte.ts"

const keys = membersKeysFor("dhcw")
const roadmaps = roadmapKeysFor("dhcw")
const assignments = assignmentKeysFor("dhcw")
const tenant = firstMembership()
function firstMembership() {
  const membership = MANAGER_SESSION.memberships[0]
  if (!membership) throw new Error("Expected a tenant")
  return membership
}
const { admin, productLead: lead, viewer } = ROLES_READ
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

function setup(overrides: Partial<MembersRepository> = {}) {
  const repository = createTestMembersRepository(
    () => Promise.resolve([me, carys]),
    overrides,
  )
  const allowed = testState(true)
  const rendered = renderMembersHook(
    () => useMemberWrite(tenant, () => allowed.value),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: apiConnected(MANAGER_SESSION),
      membersRepositoryFor: () => repository,
    },
  )
  const { authClient, queryClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected API mode")
  // What the page has read: the directory, the Admin lists, the assignments and a roadmap.
  queryClient.setQueryData(keys.list(), [me, carys])
  queryClient.setQueryData(assignments, {
    assignments: [],
    assignableMembers: [],
  })
  queryClient.setQueryData(keys.roles(), [admin, lead, viewer])
  queryClient.setQueryData(keys.invitations(), [invitation])
  queryClient.setQueryData(roadmaps.list(), [])
  queryClient.setQueryData(roadmaps.items("producta"), [])
  async function submit(change: MemberChange) {
    rendered.result.current.submit(change)
    flushSync()
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0)
    })
  }
  const cached = (queryKey: readonly unknown[]) =>
    queryClient.getQueryCache().find({ queryKey, exact: true })
  /** Gives or takes away the page's say that the person may manage members. */
  function allow(next: boolean) {
    allowed.value = next
    flushSync()
  }
  return { ...rendered, authClient, submit, cached, allow }
}

const demoteMe: MemberChange = {
  kind: "access",
  assign: [],
  unassign: [],
  member: me,
  role: viewer,
  from: admin,
}
const removeMe: MemberChange = { kind: "remove", member: me }

it("checks the session before forgetting the Admin lists after a self-demotion, and reads only the roadmap list and the assignments again (D15)", async () => {
  const { authClient, submit, cached, result } = setup({
    changeMemberRole: () =>
      Promise.resolve({
        status: "changed",
        member: { ...me, role: ROLES.viewer, management: null },
      }),
  })
  const listsAtCheck: unknown[] = []
  let assignmentsAtCheck: boolean | undefined
  vi.mocked(authClient.refreshSession).mockImplementation(() => {
    listsAtCheck.push(cached(keys.roles()), cached(keys.invitations()))
    assignmentsAtCheck ??= cached(assignments)?.state.isInvalidated
    authClient.setState(connectedWith([]))
    return Promise.resolve()
  })

  await submit(demoteMe)

  // The first check, before anything is forgotten or read again.
  expect(listsAtCheck.slice(0, 2).every(Boolean)).toBe(true)
  expect(assignmentsAtCheck).toBe(false)
  expect(cached(assignments)?.state.isInvalidated).toBe(true)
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
    authClient.setState(connectedWith(null))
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

it("forgets the Admin lists and asks for a refresh when the session check after an answered self-removal fails, still confirming the leave later (D15)", async () => {
  const { heldState, submit, result, cached } = setup({
    removeMember: () => Promise.resolve({ status: "removed" }),
  })

  await submit(removeMe)

  expect(result.current.notice).toEqual({ kind: "refresh" })
  expect(cached(keys.roles())).toBeUndefined()
  expect(cached(keys.invitations())).toBeUndefined()
  // A later check, or one that superseded this, drops the tenant: the person left it.
  heldState.discard("tenant-removed", "dhcw")
  expect(heldState.getSnapshot().notice).toMatchObject({
    reason: "tenant-left",
  })
})

it("treats a removal as news again when an unconfirmed self-removal leaves the person a member", async () => {
  const { heldState, submit, result } = setup({
    removeMember: () => Promise.resolve({ status: "unconfirmed" }),
  })

  await submit(removeMe)

  expect(result.current.notice).toEqual({ kind: "unconfirmed" })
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
      authClient.setState(connectedWith(null))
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

it.each(["not-found", "forbidden"] as const)(
  "asks for a refresh when a self-demotion refused as %s can't be confirmed by the session (D8)",
  async (kind) => {
    const { submit, result, cached } = setup({
      changeMemberRole: () => Promise.reject(new AppError(kind)),
    })

    await submit(demoteMe)

    expect(result.current.problem).toBeUndefined()
    expect(result.current.notice).toEqual({ kind: "roleUnconfirmed" })
    if (kind === "forbidden") expect(cached(keys.roles())).toBeUndefined()
    else expect(cached(keys.list())?.state.isInvalidated).toBe(true)
  },
)

it("says nothing of another member when a not-found came from the person's own removal meanwhile (D20)", async () => {
  const { authClient, submit, result } = setup({
    removeMember: () => Promise.reject(new AppError("not-found")),
  })
  vi.mocked(authClient.refreshSession).mockImplementation(() => {
    authClient.setState(connectedWith(null))
    return Promise.resolve()
  })

  await submit({ kind: "remove", member: carys })

  expect(result.current.notice).toBeNull()
})

it("reports a write's 401 as the session's end, keeping the panel open to try again (ADR-018)", async () => {
  const { authClient, submit, result } = setup({
    changeMemberRole: () => Promise.reject(new AppError("unauthenticated")),
  })

  await submit({
    kind: "access",
    assign: [],
    unassign: [],
    member: carys,
    role: viewer,
    from: lead,
  })

  expect(authClient.reportUnauthenticated).toHaveBeenCalledOnce()
  expect(authClient.getSnapshot().status).toBe("expired")
  expect(result.current.problem).toBe("interrupted")
  expect(result.current.notice).toBeNull()
})

it.each([
  ["a revoke", "pending"],
  ["a Dismiss", "expired"],
] as const)(
  "says on the page that the session ended under %s, whose question can't, through expiry",
  async (_name, status) => {
    const { authClient, submit, result } = setup({
      revokeInvitation: () => Promise.reject(new AppError("unauthenticated")),
    })

    await submit({ kind: "revoke", invitation: { ...invitation, status } })

    expect(authClient.getSnapshot().status).toBe("expired")
    expect(result.current.notice).toEqual({ kind: "interrupted" })
  },
)

it("says a failed Dismiss on the page, naming no one, so it shows through expiry", async () => {
  const { authClient, submit, result } = setup({
    revokeInvitation: () => Promise.reject(new AppError("unknown")),
  })

  await submit({
    kind: "revoke",
    invitation: { ...invitation, status: "expired" },
  })
  authClient.setState({ status: "expired", session: MANAGER_SESSION })
  flushSync()

  expect(result.current.notice).toEqual({ kind: "dismissFailed" })
})

it("hides a notice naming an invitee once the person may no longer manage members", async () => {
  const { submit, result, allow } = setup({
    revokeInvitation: () => Promise.resolve({ status: "notPending" }),
  })

  await submit({ kind: "revoke", invitation })
  expect(result.current.notice).toMatchObject({ kind: "notPending" })
  allow(false)

  expect(result.current.notice).toBeNull()
})

it("hides a notice naming an invitee while the session is expired, showing it again on reconnect", async () => {
  const { authClient, submit, result } = setup({
    revokeInvitation: () => Promise.resolve({ status: "revoked" }),
  })

  await submit({ kind: "revoke", invitation })
  authClient.setState({ status: "expired", session: MANAGER_SESSION })
  flushSync()
  expect(result.current.notice).toBeNull()
  authClient.setState(apiConnected(MANAGER_SESSION))
  flushSync()

  expect(result.current.notice).toMatchObject({ kind: "revoked" })
})

it("keeps the notice of the person's own new role once they may no longer manage members", async () => {
  const { authClient, submit, result, allow } = setup({
    changeMemberRole: () =>
      Promise.resolve({
        status: "changed",
        member: { ...me, role: ROLES.viewer, management: null },
      }),
  })
  vi.mocked(authClient.refreshSession).mockImplementation(() => {
    authClient.setState(connectedWith([]))
    return Promise.resolve()
  })

  await submit(demoteMe)
  allow(false)

  expect(result.current.notice).toMatchObject({ kind: "roleChanged" })
})

it("still reports what a change came to when its permission went while it ran", async () => {
  const pending = holdCall(() =>
    Promise.resolve({
      status: "changed" as const,
      member: { ...me, role: ROLES.viewer, management: null },
    }),
  )
  const { result, allow, queryClient } = setup({
    changeMemberRole: pending.held,
  })
  const settled = vi.fn()
  result.current.submit(demoteMe, settled)
  flushSync()
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  allow(false)
  pending.release()
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0)
  })

  expect(settled).toHaveBeenCalledOnce()
  expect(settled.mock.calls[0]?.[0]).toMatchObject({
    notice: { kind: "roleChanged" },
  })
})

it("keeps no member's emails in the mutation cache once it unmounts", async () => {
  const { submit, queryClient, unmount } = setup({
    removeMember: () => Promise.resolve({ status: "removed" }),
  })

  await submit({ kind: "remove", member: carys })
  unmount()

  await waitFor(() => {
    expect(
      JSON.stringify(
        queryClient
          .getMutationCache()
          .getAll()
          .map((m) => m.state.variables),
      ),
    ).not.toContain("c@care.example")
  })
})

it.each([
  [
    "a role change",
    {
      changeMemberRole: () =>
        Promise.resolve({ status: "changed", member: carys }),
    },
    {
      kind: "access",
      assign: [],
      unassign: [],
      member: carys,
      role: viewer,
      from: lead,
    },
  ],
  [
    "an unconfirmed role change",
    { changeMemberRole: () => Promise.resolve({ status: "unconfirmed" }) },
    {
      kind: "access",
      assign: [],
      unassign: [],
      member: carys,
      role: viewer,
      from: lead,
    },
  ],
  [
    "a removal",
    { removeMember: () => Promise.resolve({ status: "removed" }) },
    { kind: "remove", member: carys },
  ],
  [
    "an unconfirmed removal",
    { removeMember: () => Promise.resolve({ status: "unconfirmed" }) },
    { kind: "remove", member: carys },
  ],
  [
    "a removal of a member already gone",
    { removeMember: () => Promise.reject(new AppError("not-found")) },
    { kind: "remove", member: carys },
  ],
] satisfies [string, Partial<MembersRepository>, MemberChange][])(
  "reads the assignments again after %s, which may end some (STY-169 D11)",
  async (_, overrides, change) => {
    const { submit, cached } = setup(overrides)

    await submit(change)

    expect(cached(assignments)?.state.isInvalidated).toBe(true)
  },
)

it("reads the assignments again after a role change that lands during their first read", async () => {
  const { submit, queryClient } = setup({
    changeMemberRole: () =>
      Promise.resolve({ status: "changed", member: carys }),
  })
  const before: RoadmapAssignments = {
    assignments: [],
    assignableMembers: null,
  }
  const after: RoadmapAssignments = { assignments: [], assignableMembers: [] }
  const first = holdCall(() => Promise.resolve(before))
  const read = vi
    .fn<() => Promise<RoadmapAssignments>>()
    .mockImplementationOnce(() => first.held())
    .mockResolvedValue(after)
  queryClient.removeQueries({ queryKey: assignments, exact: true })
  const observer = new QueryObserver(queryClient, {
    queryKey: assignments,
    queryFn: read,
  })
  const unsubscribe = observer.subscribe(() => undefined)
  try {
    await waitFor(() => {
      expect(read).toHaveBeenCalledOnce()
    })

    await submit({
      kind: "access",
      assign: [],
      unassign: [],
      member: carys,
      role: viewer,
      from: lead,
    })
    first.release()

    await waitFor(() => {
      expect(observer.getCurrentResult().data).toBe(after)
    })
    expect(read).toHaveBeenCalledTimes(2)
  } finally {
    unsubscribe()
  }
})

it("leaves the assignments alone when an invitation has gone", async () => {
  const { submit, result, cached } = setup({
    revokeInvitation: () => Promise.reject(new AppError("not-found")),
  })

  await submit({ kind: "revoke", invitation })

  expect(result.current.notice).toEqual({
    kind: "invitationGone",
    email: "alun@care.example",
  })
  expect(cached(assignments)?.state.isInvalidated).toBe(false)
})

it("leaves the assignments alone when the tenant is let go before a role change answers", async () => {
  const pending = holdCall(() =>
    Promise.resolve({ status: "changed" as const, member: carys }),
  )
  const { heldState, queryClient, result } = setup({
    changeMemberRole: pending.held,
  })
  const invalidate = vi.spyOn(queryClient, "invalidateQueries")
  result.current.submit({
    kind: "access",
    assign: [],
    unassign: [],
    member: carys,
    role: viewer,
    from: lead,
  })
  flushSync()
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  heldState.discard("tenant-removed", "dhcw")
  invalidate.mockClear()
  pending.release()
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0)
  })

  expect(invalidate).not.toHaveBeenCalledWith({ queryKey: assignments })
})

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

    await submit({
      kind: "access",
      assign: [],
      unassign: [],
      member: carys,
      role: viewer,
      from: lead,
    })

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

  await submit({
    kind: "access",
    assign: [],
    unassign: [],
    member: promoted,
    role: lead,
    from: admin,
  })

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

it("lets the adapter settle a change made offline (D11)", async () => {
  const revokeInvitation = vi.fn(() =>
    Promise.resolve({ status: "unconfirmed" as const }),
  )
  const { submit, result } = setup({ revokeInvitation })
  onlineManager.setOnline(false)
  try {
    await submit({ kind: "revoke", invitation })
  } finally {
    onlineManager.setOnline(true)
  }
  expect(revokeInvitation).toHaveBeenCalledWith("one")
  expect(result.current.notice).toEqual({ kind: "unconfirmed" })
})

it("leaves the caches and notice alone when the tenant is let go before the answer", async () => {
  const pending = holdCall(() =>
    Promise.resolve({ status: "revoked" as const }),
  )
  const { heldState, queryClient, result } = setup({
    revokeInvitation: pending.held,
  })
  const invalidate = vi.spyOn(queryClient, "invalidateQueries")
  const cancel = vi.spyOn(queryClient, "cancelQueries")
  result.current.submit({ kind: "revoke", invitation })
  flushSync()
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
  // A fresh read for the next session must not be cancelled by this late answer.
  expect(cancel).not.toHaveBeenCalled()
  expect(result.current.notice).toBeNull()
})

it("marks no leave when the person's own removal answers after a sign-out", async () => {
  const pending = holdCall(() =>
    Promise.resolve({ status: "removed" as const }),
  )
  const { heldState, authClient, queryClient, result } = setup({
    removeMember: pending.held,
  })
  result.current.submit(removeMe)
  flushSync()
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  heldState.discard("sign-out")
  pending.release()
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0)
  })

  expect(authClient.refreshSession).not.toHaveBeenCalled()
  heldState.discard("tenant-removed", "dhcw")
  expect(heldState.getSnapshot().notice).toMatchObject({
    reason: "tenant-removed",
  })
})
