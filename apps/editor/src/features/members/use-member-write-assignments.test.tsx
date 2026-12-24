import { act, waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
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
  ROLES_READ,
} from "./testing/test-members"
import { useMemberWrite, type MemberChange } from "./use-member-write"

// `Manage member`'s Save changes (STY-169 D7): the role first, then each assignment, one
// at a time, stopping at the first that doesn't land, and saying what saved.

const keys = membersKeysFor("dhcw")
const roadmaps = roadmapKeysFor("dhcw")
const assignments = assignmentKeysFor("dhcw")
const tenant = firstMembership()
function firstMembership() {
  const membership = MANAGER_SESSION.memberships[0]
  if (!membership) throw new Error("Expected a tenant")
  return membership
}
const { productLead: lead, viewer } = ROLES_READ
const me = createTestMember("Bethan", {
  personId: MANAGER_SESSION.personId,
  role: ROLES.admin,
  management: createTestManagement({ emails: ["b@care.example"] }),
})
const nia = createTestMember("Nia", {
  management: createTestManagement({ emails: ["n@care.example"] }),
})
const huw = createTestMember("Huw", {
  role: ROLES.viewer,
  management: createTestManagement({ emails: ["h@care.example"] }),
})
const APP = createTestRoadmap("app", "NHS Wales App", {
  itemsLocation: "u-app",
})
const RECORD = createTestRoadmap("record", "Shared care record", {
  itemsLocation: "u-record",
})
const NOTES = createTestRoadmap("notes", "Nursing notes", {
  itemsLocation: "u-notes",
})

type Writes = Partial<
  Pick<RoadmapAssignmentsRepository, "assignLead" | "unassignLead">
>

function setup(
  writes: Writes = {},
  overrides: Partial<MembersRepository> = {},
) {
  const repository = createTestMembersRepository(
    overrides.listMembers ?? (() => Promise.resolve([me, nia, huw])),
    overrides,
  )
  const leads = createTestAssignmentsRepository(
    [{ assignments: [], assignableMembers: [] }],
    writes,
  )
  const rendered = renderHookWithProviders(() => useMemberWrite(tenant, true), {
    scope: () => "dhcw",
    authMode: "api",
    authState: apiConnected(MANAGER_SESSION),
    membersRepositoryFor: () => repository,
    assignmentsRepositoryFor: () => leads.repository,
  })
  const { authClient, queryClient } = rendered
  if (authClient.mode !== "api") throw new Error("Expected API mode")
  queryClient.setQueryData(keys.list(), [me, nia, huw])
  queryClient.setQueryData(assignments, {
    assignments: [],
    assignableMembers: [],
  })
  queryClient.setQueryData(roadmaps.list(), [APP, RECORD, NOTES])
  queryClient.setQueryData(roadmaps.items("app"), [])
  async function submit(change: MemberChange) {
    act(() => {
      rendered.result.current.submit(change)
    })
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0)
    })
  }
  const invalidated = (queryKey: readonly unknown[]) =>
    queryClient.getQueryCache().find({ queryKey, exact: true })?.state
      .isInvalidated
  return { ...rendered, authClient, submit, invalidated, leads, repository }
}

/** A save of `member`'s assignments, keeping their role unless `role` is given. */
function save(
  member: Member,
  changes: Partial<Extract<MemberChange, { kind: "access" }>>,
): MemberChange {
  return {
    kind: "access",
    member,
    role: null,
    from: undefined,
    assign: [],
    unassign: [],
    ...changes,
  }
}

it("assigns, then unassigns, one roadmap at a time in the order given, and reads the assignments and roadmaps again (D7)", async () => {
  const order: string[] = []
  const { submit, result, leads, repository, invalidated } = setup({
    assignLead: (roadmap) => {
      order.push(`assign ${roadmap.itemsLocation}`)
      return Promise.resolve({ status: "assigned" })
    },
    unassignLead: (roadmap) => {
      order.push(`unassign ${roadmap.itemsLocation}`)
      return Promise.resolve({ status: "unassigned" })
    },
  })
  const changeMemberRole = vi.spyOn(repository, "changeMemberRole")

  await submit(save(nia, { assign: [APP, NOTES], unassign: [RECORD] }))

  expect(order).toEqual(["assign u-app", "assign u-notes", "unassign u-record"])
  expect(leads.assignLead).toHaveBeenCalledWith(APP, nia.personId)
  expect(changeMemberRole).not.toHaveBeenCalled()
  expect(result.current.problem).toBeUndefined()
  expect(result.current.notice).toEqual({
    kind: "assignmentsSaved",
    name: "Nia",
    role: null,
    self: false,
  })
  expect(invalidated(assignments)).toBe(true)
  expect(invalidated(roadmaps.list())).toBe(true)
  expect(invalidated(roadmaps.items("app"))).toBe(false)
})

it("changes the role before assigning, so promoting and assigning is one save (D7, D10)", async () => {
  const order: string[] = []
  const promoted = { ...huw, role: ROLES.productLead }
  const { submit, result, invalidated } = setup(
    {
      assignLead: () => {
        order.push("assign")
        return Promise.resolve({ status: "assigned" })
      },
    },
    {
      changeMemberRole: () => {
        order.push("role")
        return Promise.resolve({ status: "changed", member: promoted })
      },
    },
  )

  await submit(save(huw, { role: lead, from: viewer, assign: [APP] }))

  expect(order).toEqual(["role", "assign"])
  expect(result.current.notice).toEqual({
    kind: "assignmentsSaved",
    name: "Huw",
    role: lead,
    self: false,
  })
  expect(invalidated(keys.list())).toBe(true)
  expect(invalidated(assignments)).toBe(true)
  expect(invalidated(roadmaps.list())).toBe(true)
})

it("sends no assignment write once the new role may not edit roadmaps, as the API ends them with it (D7)", async () => {
  const { submit, result, leads } = setup(
    {},
    {
      changeMemberRole: () =>
        Promise.resolve({
          status: "changed",
          member: { ...nia, role: ROLES.viewer },
        }),
    },
  )

  await submit(
    save(nia, { role: viewer, from: lead, assign: [APP], unassign: [RECORD] }),
  )

  expect(leads.assignLead).not.toHaveBeenCalled()
  expect(leads.unassignLead).not.toHaveBeenCalled()
  expect(result.current.notice).toEqual({
    kind: "roleChanged",
    name: "Nia",
    role: viewer,
    self: false,
  })
})

it.each([
  ["fails", () => Promise.reject(new AppError("unknown")), "failed"],
  [
    "is refused as the last Admin",
    () => Promise.resolve({ status: "lastAdmin" as const }),
    "lastAdmin",
  ],
] as const)(
  "stops before any assignment when the role change %s (D7)",
  async (_name, changeMemberRole, problem) => {
    const { submit, result, leads } = setup({}, { changeMemberRole })

    await submit(save(huw, { role: lead, from: viewer, assign: [APP] }))

    expect(leads.assignLead).not.toHaveBeenCalled()
    expect(result.current.problem).toBe(problem)
  },
)

it("stops before any assignment when the role change isn't confirmed, keeping the panel's problem and reading the member and assignments again (D7)", async () => {
  const { submit, result, leads, invalidated } = setup(
    {},
    { changeMemberRole: () => Promise.resolve({ status: "unconfirmed" }) },
  )

  await submit(save(huw, { role: lead, from: viewer, assign: [APP] }))

  expect(leads.assignLead).not.toHaveBeenCalled()
  expect(result.current.problem).toBe("unconfirmed")
  expect(result.current.notice).toBeNull()
  expect(invalidated(keys.list())).toBe(true)
  expect(invalidated(assignments)).toBe(true)
})

it("says an unconfirmed role change on the page when the save assigns nothing (STY-113)", async () => {
  const { submit, result } = setup(
    {},
    { changeMemberRole: () => Promise.resolve({ status: "unconfirmed" }) },
  )

  await submit(save(huw, { role: lead, from: viewer }))

  expect(result.current.problem).toBeUndefined()
  expect(result.current.notice).toEqual({ kind: "unconfirmed" })
})

it("stops at the first assignment that isn't confirmed, saying what saved and reading every list again (D7)", async () => {
  const { submit, result, leads, invalidated } = setup({
    assignLead: (roadmap) =>
      Promise.resolve({
        status: roadmap === APP ? "assigned" : "unconfirmed",
      }),
  })

  await submit(save(nia, { assign: [APP, NOTES, RECORD], unassign: [RECORD] }))

  expect(leads.assignLead).toHaveBeenCalledTimes(2)
  expect(leads.unassignLead).not.toHaveBeenCalled()
  expect(result.current.problem).toEqual({
    kind: "assignments",
    role: null,
    saved: { assign: [APP], unassign: [] },
    failed: { roadmap: NOTES, write: "assign", why: "unconfirmed" },
  })
  expect(result.current.notice).toBeNull()
  expect(invalidated(keys.list())).toBe(true)
  expect(invalidated(assignments)).toBe(true)
  expect(invalidated(roadmaps.list())).toBe(true)
})

it("holds each answer as it lands, so a read after it, before the save stops, still stands (D7)", async () => {
  let fail: (error: Error) => void = () => undefined
  const { submit, queryClient } = setup(
    {
      assignLead: (roadmap) =>
        roadmap === APP
          ? Promise.resolve({ status: "assigned" })
          : new Promise((_, reject) => {
              fail = reject
            }),
    },
    {
      changeMemberRole: () =>
        Promise.resolve({
          status: "changed",
          member: { ...huw, role: ROLES.productLead },
        }),
    },
  )

  const saving = submit(
    save(huw, { role: lead, from: viewer, assign: [APP, RECORD] }),
  )
  await waitFor(() => {
    expect(
      queryClient
        .getQueryData<Member[]>(keys.list())
        ?.find((each) => each.personId === huw.personId)?.role,
    ).toEqual(ROLES.productLead)
  })
  // Before the second write fails, a read says another Admin made Huw a Viewer again
  // and ended his assignment.
  act(() => {
    queryClient.setQueryData(keys.list(), [me, nia, huw])
    queryClient.setQueryData(assignments, {
      assignments: [],
      assignableMembers: [],
    })
    fail(new AppError("network"))
  })
  await saving

  expect(queryClient.getQueryData(keys.list())).toEqual([me, nia, huw])
  expect(queryClient.getQueryData(assignments)).toEqual({
    assignments: [],
    assignableMembers: [],
  })
})

it("names the role change that saved before an assignment failed", async () => {
  const { submit, result } = setup(
    { assignLead: () => Promise.reject(new AppError("network")) },
    {
      changeMemberRole: () =>
        Promise.resolve({
          status: "changed",
          member: { ...huw, role: ROLES.productLead },
        }),
    },
  )

  await submit(save(huw, { role: lead, from: viewer, assign: [APP] }))

  expect(result.current.problem).toEqual({
    kind: "assignments",
    role: lead,
    saved: { assign: [], unassign: [] },
    failed: { roadmap: APP, write: "assign", why: "failed" },
  })
})

it("says a member may no longer be assigned, without checking the session", async () => {
  const { submit, result, authClient } = setup({
    assignLead: () => Promise.resolve({ status: "not-eligible" }),
  })

  await submit(save(nia, { assign: [APP] }))

  expect(result.current.problem).toMatchObject({
    failed: { roadmap: APP, write: "assign", why: "notEligible" },
  })
  expect(authClient.refreshSession).not.toHaveBeenCalled()
})

it("checks the session on a refusal for permission, as the person's role may have changed (STY-168 D6)", async () => {
  const { submit, result, authClient } = setup({
    unassignLead: () => Promise.reject(new AppError("forbidden")),
  })

  await submit(save(nia, { unassign: [RECORD] }))

  expect(authClient.refreshSession).toHaveBeenCalled()
  expect(result.current.problem).toMatchObject({
    failed: { roadmap: RECORD, write: "unassign", why: "forbidden" },
  })
})

it("checks the session on a roadmap not found, keeping the panel open while the member is still listed", async () => {
  const { submit, result, authClient } = setup({
    unassignLead: () => Promise.resolve({ status: "not-found" }),
  })

  await submit(save(nia, { unassign: [RECORD] }))

  expect(authClient.refreshSession).toHaveBeenCalled()
  expect(result.current.problem).toMatchObject({
    failed: { roadmap: RECORD, write: "unassign", why: "notFound" },
  })
})

it("says the member has gone when the members read after a not-found no longer lists them (STY-113 D15)", async () => {
  let listed = [me, nia, huw]
  const { submit, result } = setup(
    { assignLead: () => Promise.resolve({ status: "not-found" }) },
    { listMembers: () => Promise.resolve(listed) },
  )
  listed = [me, huw]

  await submit(save(nia, { assign: [APP] }))

  expect(result.current.problem).toBeUndefined()
  expect(result.current.notice).toEqual({ kind: "memberGone", name: "Nia" })
})

/** Assigns `APP`, then leaves `NOTES` unconfirmed, its replay refused so. */
const stoppedAtNotes = (replayRefused: "forbidden" | "not-found"): Writes => ({
  assignLead: (roadmap) =>
    Promise.resolve(
      roadmap === APP
        ? { status: "assigned" }
        : { status: "unconfirmed", replayRefused },
    ),
})

it.each(["forbidden", "not-found"] as const)(
  "checks the session when an assignment's replay was refused as %s, still saying it isn't confirmed (CHO-143 S1)",
  async (replayRefused) => {
    const { submit, result, authClient } = setup(stoppedAtNotes(replayRefused))

    await submit(save(nia, { assign: [APP, NOTES] }))

    expect(authClient.refreshSession).toHaveBeenCalledOnce()
    expect(result.current.problem).toEqual({
      kind: "assignments",
      role: null,
      saved: { assign: [APP], unassign: [] },
      failed: { roadmap: NOTES, write: "assign", why: "unconfirmed" },
    })
    expect(result.current.notice).toBeNull()
  },
)

it("says the member has gone when an assignment's replay found nothing and the members no longer list them (CHO-143 S1, STY-169 D7)", async () => {
  let listed = [me, nia, huw]
  const { submit, result } = setup(stoppedAtNotes("not-found"), {
    listMembers: () => Promise.resolve(listed),
  })
  listed = [me, huw]

  await submit(save(nia, { assign: [APP, NOTES] }))

  expect(result.current.problem).toBeUndefined()
  expect(result.current.notice).toEqual({ kind: "memberGone", name: "Nia" })
})

it.each(["forbidden", "not-found"] as const)(
  "says nothing when an assignment's replay was refused as %s and the session shows the person's own membership ended (CHO-143 S1)",
  async (replayRefused) => {
    const { submit, result, authClient } = setup(stoppedAtNotes(replayRefused))
    vi.mocked(authClient.refreshSession).mockImplementation(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({ ...MANAGER_SESSION, memberships: [] }),
        ),
      )
      return Promise.resolve()
    })

    await submit(save(nia, { assign: [APP, NOTES] }))

    expect(result.current.problem).toBeUndefined()
    expect(result.current.notice).toBeNull()
  },
)

it("lets a 401 reach the query client, which ends the session, keeping the panel open (ADR-018)", async () => {
  const { submit, result, authClient, invalidated } = setup({
    assignLead: () => Promise.reject(new AppError("unauthenticated")),
  })

  await submit(save(nia, { assign: [APP] }))

  expect(authClient.reportUnauthenticated).toHaveBeenCalledOnce()
  expect(result.current.problem).toBe("interrupted")
  expect(invalidated(assignments)).toBe(true)
})

it("sends nothing more once the tenant is let go between writes (D7)", async () => {
  const first = holdCall(() => Promise.resolve({ status: "assigned" as const }))
  const { result, leads, heldState, queryClient } = setup({
    assignLead: first.held,
  })
  act(() => {
    result.current.submit(save(nia, { assign: [APP, NOTES] }))
  })
  await waitFor(() => {
    expect(first.held).toHaveBeenCalledOnce()
  })
  heldState.discard("tenant-removed", "dhcw")
  first.release()
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0)
  })

  expect(leads.assignLead).toHaveBeenCalledOnce()
  expect(result.current.notice).toBeNull()
})
