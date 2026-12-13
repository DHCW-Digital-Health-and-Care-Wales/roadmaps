import { waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { connectedWith, createTestMember } from "./testing/test-members"
import { useMemberRoadmaps } from "./use-member-roadmaps"

const NIA = createTestMember("Nia Williams")
const APP = createTestRoadmap("app", "NHS Wales App")
const ADDED = createTestRoadmap("added", "Added roadmap")

it("reads the roadmaps again at most once for each assignments answer naming one they lack (STY-169 D11)", async () => {
  // The roadmaps lack it, then list it, then lack it again: the same assignments answer
  // asks for no further read.
  const answers: Roadmap[][] = [[APP], [APP, ADDED], [APP]]
  const inMemory = createInMemoryRoadmapRepository([APP])
  const listRoadmaps = vi.fn(() =>
    Promise.resolve(
      answers[Math.min(listRoadmaps.mock.calls.length - 1, 2)] ?? [],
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
  const { result, queryClient } = renderHookWithProviders(
    () => useMemberRoadmaps("dhcw"),
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: connectedWith(["roadmaps:edit"]),
      repository: { ...inMemory, listRoadmaps },
      assignmentsRepositoryFor: () => assignments,
    },
  )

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
  const answers: Roadmap[][] = [[APP], [APP, ADDED]]
  const inMemory = createInMemoryRoadmapRepository([APP])
  const listRoadmaps = vi.fn(() =>
    Promise.resolve(answers[listRoadmaps.mock.calls.length - 1] ?? []),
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
  const shown: string[] = []
  const { result } = renderHookWithProviders(
    () => {
      const roadmaps = useMemberRoadmaps("dhcw")
      shown.push(roadmaps.of(NIA).kind)
      return roadmaps
    },
    {
      scope: () => "dhcw",
      authMode: "api",
      authState: connectedWith(["roadmaps:edit"]),
      repository: { ...inMemory, listRoadmaps },
      assignmentsRepositoryFor: () => assignments,
    },
  )

  await waitFor(() => {
    expect(result.current.of(NIA)).toMatchObject({ kind: "roadmaps" })
  })
  expect(new Set(shown)).toEqual(new Set(["loading", "roadmaps"]))
})
