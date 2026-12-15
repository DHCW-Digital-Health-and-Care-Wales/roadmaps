import { waitFor } from "@testing-library/svelte"
import { expect, it, vi } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { testEffect } from "@/test/test-effect-root.svelte.ts"

import { renderMembersHook } from "./testing/render-members"
import { connectedWith, createTestMember } from "./testing/test-members"
import {
  useMemberRoadmaps,
  type MemberRoadmaps,
} from "./use-member-roadmaps.svelte.ts"

const NIA = createTestMember("Nia Williams")
const APP = createTestRoadmap("app", "NHS Wales App")
const ADDED = createTestRoadmap("added", "Added roadmap")

/**
 * The hook for DHCW, with Nia assigned to `added` and the roadmaps read answering
 * `answers` in turn (the last one again once they run out). `onObserve` watches each
 * reactive value of `roadmaps.of(NIA)`.
 */
function renderMemberRoadmaps(
  answers: Roadmap[][],
  onObserve?: (roadmaps: MemberRoadmaps) => void,
) {
  const listRoadmaps = vi.fn(() =>
    Promise.resolve(
      answers[Math.min(listRoadmaps.mock.calls.length, answers.length) - 1] ??
        [],
    ),
  )
  const { repository: assignments } = createTestAssignmentsRepository([
    {
      assignments: [
        {
          personId: NIA.personId,
          displayName: NIA.displayName,
          roadmapLocation: "added",
        },
      ],
      assignableMembers: [],
    },
  ])
  const rendered = renderMembersHook(
    () => {
      const roadmaps = useMemberRoadmaps("dhcw")
      if (onObserve) {
        testEffect(() => {
          onObserve(roadmaps)
        })
      }
      return roadmaps
    },
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: connectedWith(["roadmaps:edit"]),
      repository: { ...createInMemoryRoadmapRepository([APP]), listRoadmaps },
      assignmentsRepositoryFor: () => assignments,
    },
  )
  return { ...rendered, listRoadmaps }
}

it("reads the roadmaps again at most once for each assignments answer naming one they lack (STY-169 D11)", async () => {
  // The roadmaps lack it, then list it, then lack it again: the same assignments answer
  // asks for no further read.
  const { result, queryClient, listRoadmaps } = renderMemberRoadmaps([
    [APP],
    [APP, ADDED],
    [APP],
  ])

  await waitFor(() => {
    expect(result.current.of(NIA)).toMatchObject({ kind: "roadmaps" })
  })
  expect(listRoadmaps).toHaveBeenCalledTimes(2)

  await queryClient.refetchQueries({ queryKey: roadmapKeysFor("dhcw").list() })
  await waitFor(() => {
    expect(result.current.of(NIA)).toEqual({ kind: "unknown", why: "failed" })
  })
  expect(listRoadmaps).toHaveBeenCalledTimes(3)
})

it("loads, never showing a cell as not known, until the roadmaps read again settles (STY-169 D8)", async () => {
  const shown: string[] = []
  const { result } = renderMemberRoadmaps([[APP], [APP, ADDED]], (roadmaps) => {
    shown.push(roadmaps.of(NIA).kind)
  })

  await waitFor(() => {
    expect(result.current.of(NIA)).toMatchObject({ kind: "roadmaps" })
  })
  expect(new Set(shown)).toEqual(new Set(["loading", "roadmaps"]))
})

it("checks the session once for each answer when it claims assignments:manage but the API lists no one to assign (STY-169 D10)", async () => {
  const { repository: assignments, listAssignments } =
    createTestAssignmentsRepository([
      { assignments: [], assignableMembers: null },
    ])
  const { result, authClient, queryClient } = renderMembersHook(
    () => useMemberRoadmaps("dhcw"),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: connectedWith(["members:manage", "assignments:manage"]),
      repository: createInMemoryRoadmapRepository([APP]),
      assignmentsRepositoryFor: () => assignments,
    },
  )
  if (authClient.mode !== "api") throw new Error("Expected API mode")

  await waitFor(() => {
    expect(authClient.refreshSession).toHaveBeenCalledOnce()
  })
  expect(result.current.managesAssignments).toBe(false)

  await queryClient.refetchQueries({ queryKey: assignmentKeysFor("dhcw") })
  await waitFor(() => {
    expect(listAssignments).toHaveBeenCalledTimes(2)
  })
  await waitFor(() => {
    expect(authClient.refreshSession).toHaveBeenCalledTimes(2)
  })
})

it("lets a session with assignments:manage manage them once the API lists who may be assigned", async () => {
  const { repository: assignments } = createTestAssignmentsRepository([
    { assignments: [], assignableMembers: [] },
  ])
  const { result, authClient } = renderMembersHook(
    () => useMemberRoadmaps("dhcw"),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: connectedWith(["members:manage", "assignments:manage"]),
      repository: createInMemoryRoadmapRepository([APP]),
      assignmentsRepositoryFor: () => assignments,
    },
  )
  if (authClient.mode !== "api") throw new Error("Expected API mode")

  await waitFor(() => {
    expect(result.current.assignments).toBeDefined()
  })
  expect(result.current.managesAssignments).toBe(true)
  expect(authClient.refreshSession).not.toHaveBeenCalled()
})
