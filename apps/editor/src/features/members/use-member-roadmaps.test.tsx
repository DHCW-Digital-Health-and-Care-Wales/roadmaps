import { waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
import { roadmapKeysFor } from "@/features/roadmaps/hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { connectedWith, createTestMember } from "./testing/test-members"
import { useMemberRoadmaps, type MemberRoadmaps } from "./use-member-roadmaps"

const NIA = createTestMember("Nia Williams")
const APP = createTestRoadmap("app", "NHS Wales App")
const ADDED = createTestRoadmap("added", "Added roadmap")

/**
 * The hook for DHCW, with Nia assigned to `added` and the roadmaps read answering
 * `answers` in turn (the last one again once they run out). `onRender` sees each render.
 */
function renderMemberRoadmaps(
  answers: Roadmap[][],
  onRender: (roadmaps: MemberRoadmaps) => void = () => undefined,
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
  const rendered = renderHookWithProviders(
    () => {
      const roadmaps = useMemberRoadmaps("dhcw")
      onRender(roadmaps)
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
