import { onlineManager } from "@tanstack/svelte-query"
import { render, waitFor } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { expect, it, vi } from "vitest"

import type { Lead } from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import {
  currentAuthSession,
  invalidateAuthScopedQueriesOnSessionEnd,
  removeAuthScopedQueries,
} from "@/features/auth/auth-scoped-queries"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import {
  createAppHeldState,
  discardOnSignOut,
} from "@/features/roadmaps/editing/held-state"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import ContractsTestHost from "@/features/roadmaps/testing/contracts-test-host.svelte"
import { holdCall } from "@/features/roadmaps/testing/held-call"
import { AppError } from "@/lib/errors"
import { createQueryClient } from "@/lib/query-client"
import { testState } from "@/test/test-effect-root.svelte.ts"

import {
  assignmentKeysFor,
  useRoadmapAssignments,
} from "./assignment-queries.svelte.ts"
import {
  assignmentsOf,
  createTestAssignmentsRepository,
} from "./testing/test-assignments"
import {
  useLeadWrite,
  type LeadChange,
  type LeadResult,
} from "./use-lead-write.svelte.ts"

const SESSION = createTestApiSession()
const ME: Lead = { personId: SESSION.personId, displayName: "Alex Lead" }
const RHYS: Lead = { personId: "p-rhys", displayName: "Rhys Pritchard" }
const roadmap = createTestRoadmap("producta", "Product A roadmap", {
  itemsLocation: "c0ffee00-0000-4000-8000-0000000000aa",
})
const assignments = assignmentKeysFor("dhcw")
const roadmaps = roadmapKeysFor("dhcw")

function setup(
  overrides: Partial<
    Pick<RoadmapAssignmentsRepository, "assignLead" | "unassignLead">
  > = {},
  session = SESSION,
) {
  const { repository, assignLead, unassignLead } =
    createTestAssignmentsRepository(
      [assignmentsOf(roadmap, [ME, RHYS])],
      overrides,
    )
  const queryClient = createQueryClient({
    onUnauthenticated: () => {
      authClient.reportUnauthenticated()
    },
    currentSession: () => currentAuthSession(authClient),
  })
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 },
  })
  const heldState = createAppHeldState(queryClient)
  const authClient = createFakeAuthClient(apiConnected(session), {
    mode: "api",
    onDisconnect: () => {
      removeAuthScopedQueries(queryClient)
      discardOnSignOut(heldState, authClient.getSnapshot())
    },
  })
  invalidateAuthScopedQueriesOnSessionEnd(authClient, queryClient)

  const tenant = testState("dhcw")
  let leadWrite: ReturnType<typeof useLeadWrite> | undefined
  const run = () => {
    leadWrite = useLeadWrite(() => tenant.value, roadmap)
  }
  const rendered = render(ContractsTestHost, {
    queryClient,
    authClient,
    heldState,
    scope: tenant.value,
    assignmentsRepositoryFor: () => repository,
    run,
  })
  if (authClient.mode !== "api") throw new Error("Expected API mode")
  if (!leadWrite) throw new Error("Expected useLeadWrite handle")
  const handle = leadWrite

  // What the page has read: the roadmaps, a roadmap's items and the assignments.
  queryClient.setQueryData(roadmaps.list(), [roadmap])
  queryClient.setQueryData(roadmaps.items("producta"), [])
  queryClient.setQueryData(assignments, assignmentsOf(roadmap, [ME, RHYS]))
  const store = heldState.pendingChanges.storeFor("dhcw")
  const results: LeadResult[] = []

  function start(change: LeadChange) {
    handle.submit(change, (result) => {
      results.push(result)
    })
    flushSync()
  }
  async function submit(change: LeadChange) {
    start(change)
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0)
    })
  }
  const invalidated = (queryKey: readonly unknown[]) =>
    queryClient.getQueryCache().find({ queryKey, exact: true })?.state
      .isInvalidated
  function editTitle() {
    store.update("producta", () =>
      editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
    )
    flushSync()
  }
  /** Moves the tab to another tenant, as the router's root route would. */
  async function switchTenant(next: string) {
    tenant.value = next
    await rendered.rerender({
      queryClient,
      authClient,
      heldState,
      scope: next,
      assignmentsRepositoryFor: () => repository,
      run,
    })
    flushSync()
  }
  return {
    ...rendered,
    queryClient,
    heldState,
    authClient,
    assignLead,
    unassignLead,
    store,
    results,
    handle,
    start,
    submit,
    invalidated,
    editTitle,
    switchTenant,
  }
}

it("assigns a lead to the roadmap by its location, then reads the leads and roadmaps again, not the items (D7)", async () => {
  const { assignLead, submit, results, invalidated } = setup()

  await submit({ kind: "assign", lead: RHYS })

  expect(assignLead).toHaveBeenCalledWith(roadmap, RHYS.personId)
  expect(results).toEqual([{ kind: "assigned", name: "Rhys Pritchard" }])
  expect(invalidated(assignments)).toBe(true)
  expect(invalidated(roadmaps.list())).toBe(true)
  expect(invalidated(roadmaps.items("producta"))).toBe(false)
})

it("unassigns another lead, keeping the person's own pending edits", async () => {
  const { unassignLead, submit, results, store, editTitle } = setup()
  editTitle()

  await submit({ kind: "unassign", lead: RHYS })

  expect(unassignLead).toHaveBeenCalledWith(roadmap, RHYS.personId)
  expect(results).toEqual([{ kind: "unassigned", name: "Rhys Pritchard" }])
  expect(store.getSnapshot().changes.has("producta")).toBe(true)
})

it("discards the person's pending edits only once their own unassignment is answered, then reads both again before saying so (D7)", async () => {
  const pending = holdCall(() =>
    Promise.resolve({ status: "unassigned" as const }),
  )
  const { start, results, store, editTitle, queryClient } = setup({
    unassignLead: pending.held,
  })
  editTitle()
  store.showNotice("producta", { action: "publish", kind: "published" })
  flushSync()

  start({ kind: "unassign", lead: ME })
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  // Never optimistically.
  expect(store.getSnapshot().changes.has("producta")).toBe(true)
  const refetched: string[] = []
  const invalidate = vi.spyOn(queryClient, "invalidateQueries")
  invalidate.mockImplementation(({ queryKey } = {}) => {
    refetched.push(String(queryKey?.at(-1)))
    return Promise.resolve()
  })
  pending.release()
  await waitFor(() => {
    expect(results).toHaveLength(1)
  })

  expect(results).toEqual([{ kind: "left", discarded: true }])
  expect(store.getSnapshot().changes.has("producta")).toBe(false)
  expect(store.getSnapshot().notices.has("producta")).toBe(false)
  expect(refetched).toEqual(
    expect.arrayContaining(["roadmap-assignments", "list"]),
  )
})

it("says nothing was discarded by an unassignment with no pending edits", async () => {
  const { submit, results } = setup()

  await submit({ kind: "unassign", lead: ME })

  expect(results).toEqual([{ kind: "left", discarded: false }])
})

it("still says the person left when the reads after it fail (D7)", async () => {
  const { submit, results, queryClient } = setup()
  vi.spyOn(queryClient, "invalidateQueries").mockRejectedValue(
    new AppError("network"),
  )

  await submit({ kind: "unassign", lead: ME })

  expect(results).toEqual([{ kind: "left", discarded: false }])
})

it("takes the roadmap's editing away once the person leaves it, even when the reads after fail (S2)", async () => {
  const { submit, queryClient } = setup()
  vi.spyOn(queryClient, "invalidateQueries").mockRejectedValue(
    new AppError("network"),
  )

  await submit({ kind: "unassign", lead: ME })

  expect(queryClient.getQueryData(roadmaps.list())).toEqual([
    { ...roadmap, canEdit: false, canPublish: false },
  ])
})

it("leaves the roadmap's editing to the read for a person who may edit every roadmap", async () => {
  const { submit, queryClient } = setup(
    {},
    createTestApiSession({
      memberships: SESSION.memberships.map((membership) => ({
        ...membership,
        permissions: ["roadmaps:edit", "roadmaps:edit-any"],
      })),
    }),
  )
  vi.spyOn(queryClient, "invalidateQueries").mockRejectedValue(
    new AppError("network"),
  )

  await submit({ kind: "unassign", lead: ME })

  expect(queryClient.getQueryData(roadmaps.list())).toEqual([roadmap])
})

it("says the person left, keeping their pending edits and taking editing away, when the leads read after an unconfirmed unassignment no longer name them (D6)", async () => {
  const { submit, results, store, editTitle, queryClient } = setup({
    unassignLead: () => Promise.resolve({ status: "unconfirmed" }),
  })
  editTitle()
  // The leads are read again without the person; the roadmaps' read fails.
  vi.spyOn(queryClient, "invalidateQueries").mockImplementation(
    ({ queryKey } = {}) => {
      if (queryKey?.includes("roadmap-assignments")) {
        queryClient.setQueryData(assignments, assignmentsOf(roadmap, [RHYS]))
        return Promise.resolve()
      }
      return Promise.reject(new AppError("network"))
    },
  )

  await submit({ kind: "unassign", lead: ME })

  expect(results).toEqual([{ kind: "left", discarded: false }])
  expect(store.getSnapshot().changes.has("producta")).toBe(true)
  expect(queryClient.getQueryData(roadmaps.list())).toEqual([
    { ...roadmap, canEdit: false, canPublish: false },
  ])
})

it("keeps the pending edits when the person's own unassignment is unconfirmed, and reads both again (D6)", async () => {
  const { submit, results, store, editTitle, invalidated } = setup({
    unassignLead: () => Promise.resolve({ status: "unconfirmed" }),
  })
  editTitle()

  await submit({ kind: "unassign", lead: ME })

  expect(results).toEqual([
    { kind: "problem", problem: { kind: "unconfirmed" } },
  ])
  expect(store.getSnapshot().changes.has("producta")).toBe(true)
  expect(invalidated(assignments)).toBe(true)
  expect(invalidated(roadmaps.list())).toBe(true)
})

it.each(["assign", "unassign"] as const)(
  "checks the session and reads both again when a %s finds nothing (D6)",
  async (kind) => {
    const notFound = () => Promise.resolve({ status: "not-found" as const })
    const { authClient, submit, results, store, editTitle, invalidated } =
      setup({ assignLead: notFound, unassignLead: notFound })
    editTitle()

    await submit({ kind, lead: ME })

    expect(authClient.refreshSession).toHaveBeenCalledOnce()
    expect(results).toEqual([
      { kind: "problem", problem: { kind: "notFound" } },
    ])
    expect(store.getSnapshot().changes.has("producta")).toBe(true)
    expect(invalidated(assignments)).toBe(true)
    expect(invalidated(roadmaps.list())).toBe(true)
  },
)

it("names a lead who may no longer be assigned, and reads who may be again (D6)", async () => {
  const { submit, results, invalidated } = setup({
    assignLead: () => Promise.resolve({ status: "not-eligible" }),
  })

  await submit({ kind: "assign", lead: RHYS })

  expect(results).toEqual([
    {
      kind: "problem",
      problem: { kind: "notEligible", name: "Rhys Pritchard" },
    },
  ])
  expect(invalidated(assignments)).toBe(true)
})

it("checks the session and reads both again when refused for permission (D6)", async () => {
  const { authClient, submit, results, invalidated } = setup({
    assignLead: () => Promise.reject(new AppError("forbidden")),
  })

  await submit({ kind: "assign", lead: RHYS })

  expect(authClient.refreshSession).toHaveBeenCalledOnce()
  expect(results).toEqual([
    { kind: "problem", problem: { kind: "failed", error: "forbidden" } },
  ])
  expect(invalidated(assignments)).toBe(true)
  expect(invalidated(roadmaps.list())).toBe(true)
})

it("checks the session when a refusal finding nothing carries no code (D6)", async () => {
  const { authClient, submit, results, invalidated } = setup({
    unassignLead: () => Promise.reject(new AppError("not-found")),
  })

  await submit({ kind: "unassign", lead: RHYS })

  expect(authClient.refreshSession).toHaveBeenCalledOnce()
  expect(results).toEqual([
    { kind: "problem", problem: { kind: "failed", error: "not-found" } },
  ])
  expect(invalidated(assignments)).toBe(true)
})

it("reports any other failure by its kind", async () => {
  const { authClient, submit, results } = setup({
    unassignLead: () => Promise.reject(new AppError("rate-limited")),
  })

  await submit({ kind: "unassign", lead: RHYS })

  expect(results).toEqual([
    { kind: "problem", problem: { kind: "failed", error: "rate-limited" } },
  ])
  expect(authClient.refreshSession).not.toHaveBeenCalled()
})

it("lets a 401 end the session, keeping the pending edits (ADR-018)", async () => {
  const { authClient, submit, results, store, editTitle } = setup({
    unassignLead: () => Promise.reject(new AppError("unauthenticated")),
  })
  editTitle()

  await submit({ kind: "unassign", lead: ME })

  expect(authClient.reportUnauthenticated).toHaveBeenCalledOnce()
  expect(authClient.getSnapshot().status).toBe("expired")
  expect(results).toEqual([
    {
      kind: "problem",
      problem: { kind: "failed", error: "unauthenticated" },
    },
  ])
  expect(store.getSnapshot().changes.has("producta")).toBe(true)
})

it("sends an offline write rather than queueing it (STY-113 D11)", async () => {
  const { submit, unassignLead } = setup()
  onlineManager.setOnline(false)
  try {
    await submit({ kind: "unassign", lead: RHYS })
  } finally {
    onlineManager.setOnline(true)
  }
  expect(unassignLead).toHaveBeenCalledOnce()
})

it("discards nothing, reads nothing and says nothing when the session is let go before the answer", async () => {
  const pending = holdCall(() =>
    Promise.resolve({ status: "unassigned" as const }),
  )
  const { start, results, heldState, queryClient, authClient } = setup({
    unassignLead: pending.held,
  })
  const store = heldState.pendingChanges.storeFor("dhcw")
  start({ kind: "unassign", lead: ME })
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  heldState.discard("tenant-removed", "dhcw")
  store.update("producta", () =>
    editRoadmap(NO_CHANGES, roadmap, { title: "Next session's edit" }),
  )
  flushSync()
  const invalidate = vi.spyOn(queryClient, "invalidateQueries")
  pending.release()
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0)
  })

  expect(results).toEqual([])
  expect(invalidate).not.toHaveBeenCalled()
  expect(authClient.refreshSession).not.toHaveBeenCalled()
  expect(store.getSnapshot().changes.has("producta")).toBe(true)
})

it("settles in the tenant it started in, after the tab moves to another (D7)", async () => {
  const pending = holdCall(() =>
    Promise.resolve({ status: "unassigned" as const }),
  )
  const { start, results, heldState, switchTenant, editTitle, handle } = setup({
    unassignLead: pending.held,
  })
  editTitle()
  start({ kind: "unassign", lead: ME })
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })

  await switchTenant("cwm-aur")
  // The other tenant's observer starts afresh.
  expect(handle.busy).toBe(false)
  pending.release()
  await waitFor(() => {
    expect(results).toHaveLength(1)
  })

  expect(results).toEqual([{ kind: "left", discarded: true }])
  expect(
    heldState.pendingChanges.storeFor("dhcw").getSnapshot().changes.size,
  ).toBe(0)
})

it("reads assignments reactively via useRoadmapAssignments only where a repository exists", async () => {
  const expected = assignmentsOf(roadmap, [ME, RHYS])
  const { repository, listAssignments } = createTestAssignmentsRepository([
    expected,
  ])
  const queryClient = createQueryClient({
    onUnauthenticated: () => undefined,
    currentSession: () => null,
  })
  const authClient = createFakeAuthClient(apiConnected(SESSION), {
    mode: "api",
  })
  const heldState = createAppHeldState(queryClient)
  const slug = testState<string | null>(null)
  let result: ReturnType<typeof useRoadmapAssignments> | undefined

  render(ContractsTestHost, {
    queryClient,
    authClient,
    heldState,
    assignmentsRepositoryFor: (tenantSlug) =>
      tenantSlug === "dhcw" ? repository : null,
    run: () => {
      result = useRoadmapAssignments(() => slug.value)
    },
  })

  expect(result?.available).toBe(false)
  expect(listAssignments).not.toHaveBeenCalled()

  slug.value = "dhcw"
  flushSync()
  expect(result?.available).toBe(true)
  await waitFor(() => {
    expect(result?.query.data).toEqual(expected)
  })
})
