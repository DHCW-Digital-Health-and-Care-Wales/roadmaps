import { onlineManager } from "@tanstack/react-query"
import { act, waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import type { Lead } from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import {
  createControlledScratchRepository,
  hydrateControllerAbsent,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  SCRATCH_TEST_VERSION_2,
  syncRoadmapEdit,
  written,
} from "@/features/roadmaps/editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import { holdCall } from "@/features/roadmaps/testing/held-call"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { assignmentKeysFor } from "./assignment-queries"
import {
  assignmentsOf,
  createTestAssignmentsRepository,
} from "./testing/test-assignments"
import {
  useLeadWrite,
  type LeadChange,
  type LeadResult,
} from "./use-lead-write"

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
  let tenant = "dhcw"
  const rendered = renderHookWithProviders(
    () => useLeadWrite(tenant, roadmap),
    {
      scope: () => tenant,
      authMode: "api",
      authState: apiConnected(session),
      assignmentsRepositoryFor: () => repository,
    },
  )
  const { authClient, queryClient, heldState } = rendered
  if (authClient.mode !== "api") throw new Error("Expected API mode")
  // What the page has read: the roadmaps, a roadmap's items and the assignments.
  queryClient.setQueryData(roadmaps.list(), [roadmap])
  queryClient.setQueryData(roadmaps.items("producta"), [])
  queryClient.setQueryData(assignments, assignmentsOf(roadmap, [ME, RHYS]))
  const store = heldState.pendingChanges.storeFor("dhcw")
  const results: LeadResult[] = []
  function start(change: LeadChange) {
    act(() => {
      rendered.result.current.submit(change, (result) => {
        results.push(result)
      })
    })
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
    act(() => {
      store.update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
      )
    })
  }
  /** Moves the tab to another tenant, as the router's root route would. */
  function switchTenant(next: string) {
    tenant = next
    rendered.rerender()
  }
  return {
    ...rendered,
    authClient,
    assignLead,
    unassignLead,
    store,
    results,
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
  act(() => {
    store.showNotice("producta", { action: "publish", kind: "published" })
  })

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

it("takes the roadmap's editing and scratch presence away once the person leaves it, even when the reads after fail (S2, STY-183 D10)", async () => {
  const { submit, queryClient } = setup()
  queryClient.setQueryData(roadmaps.list(), [{ ...roadmap, hasScratch: true }])
  vi.spyOn(queryClient, "invalidateQueries").mockRejectedValue(
    new AppError("network"),
  )

  await submit({ kind: "unassign", lead: ME })

  expect(queryClient.getQueryData(roadmaps.list())).toEqual([
    { ...roadmap, canEdit: false, canPublish: false, hasScratch: false },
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
  queryClient.setQueryData(roadmaps.list(), [{ ...roadmap, hasScratch: true }])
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
    { ...roadmap, canEdit: false, canPublish: false, hasScratch: false },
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

it.each([
  ["assign", "forbidden"],
  ["assign", "not-found"],
  ["unassign", "forbidden"],
  ["unassign", "not-found"],
] as const)(
  "checks the session, reads both again and says an %s is unconfirmed when its replay was refused as %s (CHO-143 S1)",
  async (kind, replayRefused) => {
    const unconfirmed = () =>
      Promise.resolve({ status: "unconfirmed" as const, replayRefused })
    const { authClient, submit, results, invalidated } = setup({
      assignLead: unconfirmed,
      unassignLead: unconfirmed,
    })

    await submit({ kind, lead: RHYS })

    expect(authClient.refreshSession).toHaveBeenCalledOnce()
    expect(results).toEqual([
      { kind: "problem", problem: { kind: "unconfirmed" } },
    ])
    expect(invalidated(assignments)).toBe(true)
    expect(invalidated(roadmaps.list())).toBe(true)
  },
)

it("checks the session before reading whether the person's own unassignment landed, when its replay was refused (CHO-143 S1)", async () => {
  const { authClient, submit, results, queryClient } = setup({
    unassignLead: () =>
      Promise.resolve({ status: "unconfirmed", replayRefused: "forbidden" }),
  })
  vi.spyOn(queryClient, "invalidateQueries").mockImplementation(
    ({ queryKey } = {}) => {
      expect(authClient.refreshSession).toHaveBeenCalledOnce()
      if (queryKey?.includes("roadmap-assignments"))
        queryClient.setQueryData(assignments, assignmentsOf(roadmap, [RHYS]))
      return Promise.resolve()
    },
  )

  await submit({ kind: "unassign", lead: ME })

  expect(results).toEqual([{ kind: "left", discarded: false }])
})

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
  act(() => {
    store.update("producta", () =>
      editRoadmap(NO_CHANGES, roadmap, { title: "Next session's edit" }),
    )
  })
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
  const { start, results, heldState, switchTenant, editTitle, result } = setup({
    unassignLead: pending.held,
  })
  editTitle()
  start({ kind: "unassign", lead: ME })
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })

  switchTenant("cwm-aur")
  // The other tenant's observer starts afresh.
  expect(result.current.busy).toBe(false)
  pending.release()
  await waitFor(() => {
    expect(results).toHaveLength(1)
  })

  expect(results).toEqual([{ kind: "left", discarded: true }])
  expect(
    heldState.pendingChanges.storeFor("dhcw").getSnapshot().changes.size,
  ).toBe(0)
})

it("detaches the roadmap's scratch controller before local discard on self-unassignment, sending zero DELETE and ignoring late PUT answers (STY-186 D15)", async () => {
  const scratchDouble = createControlledScratchRepository()
  const { repository } = createTestAssignmentsRepository([
    assignmentsOf(roadmap, [ME, RHYS]),
  ])
  const rendered = renderHookWithProviders(
    () => useLeadWrite("dhcw", roadmap),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: apiConnected(SESSION),
      assignmentsRepositoryFor: () => repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    },
  )
  const { queryClient, heldState } = rendered
  queryClient.setQueryData(roadmaps.list(), [roadmap])
  queryClient.setQueryData(roadmaps.items("producta"), [])
  queryClient.setQueryData(assignments, assignmentsOf(roadmap, [ME, RHYS]))

  const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
  const hydrating = controller?.hydrate(roadmap, [])
  scratchDouble.reads[0]?.control.resolve({ status: "absent" })
  await hydrating

  const detachSpy = vi.spyOn(heldState.scratchSync, "detachRoadmap")
  const store = heldState.pendingChanges.storeFor("dhcw")
  act(() => {
    store.update("producta", () =>
      editRoadmap(NO_CHANGES, roadmap, { title: "In-flight private edit" }),
    )
  })
  await waitFor(() => {
    expect(scratchDouble.writes).toHaveLength(1)
  })

  const results: LeadResult[] = []
  act(() => {
    rendered.result.current.submit({ kind: "unassign", lead: ME }, (result) => {
      results.push(result)
    })
  })
  await waitFor(() => {
    expect(results).toEqual([{ kind: "left", discarded: true }])
  })

  expect(detachSpy).toHaveBeenCalledWith("dhcw", "producta")
  expect(scratchDouble.discards).toHaveLength(0)

  // A late PUT answer from before unassignment must be ignored after detach.
  scratchDouble.writes[0]?.control.resolve(
    written("0190f1c2-0000-7000-8000-0000000000b1", Date.now()),
  )
  await Promise.resolve()
  expect(controller?.getSnapshot().version).toBeNull()
  expect(scratchDouble.discards).toHaveLength(0)
})

it("keeps a Tenant Admin's local edits, notices, cached edit access and live scratch sync intact on self-unassignment (STY-198 S3)", async () => {
  const scratchDouble = createControlledScratchRepository()
  const adminSession = createTestApiSession({
    memberships: SESSION.memberships.map((membership) => ({
      ...membership,
      permissions: ["roadmaps:edit", "roadmaps:edit-any"],
    })),
  })
  const { repository } = createTestAssignmentsRepository([
    assignmentsOf(roadmap, [ME, RHYS]),
  ])
  const rendered = renderHookWithProviders(
    () => useLeadWrite("dhcw", roadmap),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: apiConnected(adminSession),
      assignmentsRepositoryFor: () => repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    },
  )
  const { queryClient, heldState } = rendered
  const adminRoadmap = { ...roadmap, hasScratch: true }
  queryClient.setQueryData(roadmaps.list(), [roadmap])
  queryClient.setQueryData(roadmaps.items("producta"), [])
  queryClient.setQueryData(assignments, assignmentsOf(roadmap, [ME, RHYS]))
  vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue()

  // Hydrate and confirm one private edit so cached `hasScratch` is genuinely true on the
  // server, then queue a second in-flight PUT during self-unassignment (STY-198 S3).
  const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
  const store = heldState.pendingChanges.storeFor("dhcw")
  await syncRoadmapEdit(
    controller,
    scratchDouble,
    store,
    roadmap,
    () => editRoadmap(NO_CHANGES, roadmap, { title: "Synced admin edit" }),
    { items: [] },
  )
  expect(queryClient.getQueryData(roadmaps.list())).toEqual([adminRoadmap])

  const detachSpy = vi.spyOn(heldState.scratchSync, "detachRoadmap")
  act(() => {
    store.update("producta", (current) =>
      editRoadmap(current, roadmap, { title: "Admin private edit" }),
    )
    store.showNotice("producta", { action: "publish", kind: "published" })
  })
  await waitFor(() => {
    expect(scratchDouble.writes).toHaveLength(2)
  })

  const results: LeadResult[] = []
  act(() => {
    rendered.result.current.submit({ kind: "unassign", lead: ME }, (result) => {
      results.push(result)
    })
  })
  await waitFor(() => {
    expect(results).toEqual([{ kind: "left", discarded: false }])
  })

  expect(detachSpy).not.toHaveBeenCalled()
  expect(store.getSnapshot().changes.has("producta")).toBe(true)
  expect(store.getSnapshot().notices.has("producta")).toBe(true)
  expect(queryClient.getQueryData(roadmaps.list())).toEqual([adminRoadmap])
  expect(scratchDouble.discards).toHaveLength(0)

  // The Admin's in-flight scratch PUT settles cleanly after self-unassignment.
  scratchDouble.writes[1]?.control.resolve(
    written(SCRATCH_TEST_VERSION_2, SCRATCH_TEST_TIME_1),
  )
  await waitFor(() => {
    expect(controller?.getSnapshot()).toMatchObject({
      phase: "synced",
      version: SCRATCH_TEST_VERSION_2,
      hasUnsyncedWork: false,
    })
  })
})

it("follows the re-read roadmap list when a stale Admin session was demoted before self-unassignment (STY-198 S3)", async () => {
  const scratchDouble = createControlledScratchRepository()
  const staleAdminSession = createTestApiSession({
    memberships: SESSION.memberships.map((membership) => ({
      ...membership,
      permissions: ["roadmaps:edit", "roadmaps:edit-any"],
    })),
  })
  const { repository } = createTestAssignmentsRepository([
    assignmentsOf(roadmap, [ME, RHYS]),
  ])
  const rendered = renderHookWithProviders(
    () => useLeadWrite("dhcw", roadmap),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: apiConnected(staleAdminSession),
      assignmentsRepositoryFor: () => repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    },
  )
  const { queryClient, heldState } = rendered
  queryClient.setQueryData(roadmaps.list(), [{ ...roadmap, hasScratch: true }])
  queryClient.setQueryData(roadmaps.items("producta"), [])
  queryClient.setQueryData(assignments, assignmentsOf(roadmap, [ME, RHYS]))

  // Server re-read reports edit access ended after demotion + self-unassign.
  vi.spyOn(queryClient, "invalidateQueries").mockImplementation(
    ({ queryKey } = {}) => {
      if (queryKey?.includes("list")) {
        queryClient.setQueryData(
          roadmaps.list(),
          [
            {
              ...roadmap,
              canEdit: false,
              canPublish: false,
              hasScratch: false,
            },
          ],
          { updatedAt: Date.now() + 10 },
        )
      }
      return Promise.resolve()
    },
  )

  const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
  await hydrateControllerAbsent(controller, scratchDouble, roadmap, [])
  const store = heldState.pendingChanges.storeFor("dhcw")
  act(() => {
    store.update("producta", () =>
      editRoadmap(NO_CHANGES, roadmap, { title: "Lost on demotion" }),
    )
    store.showNotice("producta", { action: "publish", kind: "published" })
  })
  await waitFor(() => {
    expect(scratchDouble.writes).toHaveLength(1)
  })
  scratchDouble.writes[0]?.control.resolve(
    written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
  )

  const results: LeadResult[] = []
  act(() => {
    rendered.result.current.submit({ kind: "unassign", lead: ME }, (result) => {
      results.push(result)
    })
  })
  await waitFor(() => {
    expect(results).toEqual([{ kind: "left", discarded: true }])
  })
  expect(store.getSnapshot().changes.has("producta")).toBe(false)
  expect(store.getSnapshot().notices.has("producta")).toBe(false)
  expect(controller?.getSnapshot().phase).toBe("idle")
  expect(scratchDouble.discards).toHaveLength(0)
})

it("follows the re-read roadmap list when a stale Product Lead session was promoted to Admin before self-unassignment (STY-198 S3)", async () => {
  const scratchDouble = createControlledScratchRepository()
  const { repository } = createTestAssignmentsRepository([
    assignmentsOf(roadmap, [ME, RHYS]),
  ])
  const rendered = renderHookWithProviders(
    () => useLeadWrite("dhcw", roadmap),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: apiConnected(SESSION),
      assignmentsRepositoryFor: () => repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    },
  )
  const { queryClient, heldState } = rendered
  const kept = { ...roadmap, canEdit: true, canPublish: true, hasScratch: true }
  queryClient.setQueryData(roadmaps.list(), [kept])
  queryClient.setQueryData(roadmaps.items("producta"), [])
  queryClient.setQueryData(assignments, assignmentsOf(roadmap, [ME, RHYS]))

  // Server re-read reports the promoted person still holds edit access and scratch.
  vi.spyOn(queryClient, "invalidateQueries").mockImplementation(
    ({ queryKey } = {}) => {
      if (queryKey?.includes("list")) {
        queryClient.setQueryData(roadmaps.list(), [kept], {
          updatedAt: Date.now() + 10,
        })
      }
      return Promise.resolve()
    },
  )

  const controller = heldState.scratchSync.controllerFor("dhcw", "producta")
  await hydrateControllerAbsent(controller, scratchDouble, kept, [])
  const store = heldState.pendingChanges.storeFor("dhcw")
  act(() => {
    store.update("producta", () =>
      editRoadmap(NO_CHANGES, kept, { title: "Kept after promotion" }),
    )
  })
  await waitFor(() => {
    expect(scratchDouble.writes).toHaveLength(1)
  })

  const results: LeadResult[] = []
  act(() => {
    rendered.result.current.submit({ kind: "unassign", lead: ME }, (result) => {
      results.push(result)
    })
  })
  await waitFor(() => {
    expect(results).toEqual([{ kind: "left", discarded: false }])
  })
  expect(store.getSnapshot().changes.has("producta")).toBe(true)
  expect(controller?.getSnapshot().phase).toBe("syncing")
  expect(scratchDouble.discards).toHaveLength(0)
})

it("keeps a promoted member's fresh canEdit on an unconfirmed self-unassignment whose re-read says they left (STY-198 S3)", async () => {
  const { repository } = createTestAssignmentsRepository(
    [assignmentsOf(roadmap, [ME, RHYS])],
    { unassignLead: () => Promise.resolve({ status: "unconfirmed" }) },
  )
  const rendered = renderHookWithProviders(
    () => useLeadWrite("dhcw", roadmap),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: apiConnected(SESSION),
      assignmentsRepositoryFor: () => repository,
    },
  )
  const { queryClient } = rendered
  const kept = { ...roadmap, canEdit: true, canPublish: true, hasScratch: true }
  queryClient.setQueryData(roadmaps.list(), [kept])
  queryClient.setQueryData(assignments, assignmentsOf(roadmap, [ME, RHYS]))

  vi.spyOn(queryClient, "invalidateQueries").mockImplementation(
    ({ queryKey } = {}) => {
      const updatedAt = Date.now() + 10
      if (queryKey?.includes("roadmap-assignments")) {
        queryClient.setQueryData(assignments, assignmentsOf(roadmap, [RHYS]), {
          updatedAt,
        })
      }
      if (queryKey?.includes("list")) {
        queryClient.setQueryData(roadmaps.list(), [kept], { updatedAt })
      }
      return Promise.resolve()
    },
  )

  const results: LeadResult[] = []
  act(() => {
    rendered.result.current.submit({ kind: "unassign", lead: ME }, (result) => {
      results.push(result)
    })
  })
  await waitFor(() => {
    expect(results).toEqual([{ kind: "left", discarded: false }])
  })
  expect(queryClient.getQueryData(roadmaps.list())).toEqual([kept])
})
