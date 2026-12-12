import { vi } from "vitest"

import type {
  Lead,
  RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"

/** A tenant's assignments (test code only): `leads` of `roadmap`, and who may be assigned. */
export function assignmentsOf(
  roadmap: Pick<Roadmap, "itemsLocation">,
  leads: readonly Lead[],
  assignableMembers: readonly Lead[] | null = [],
): RoadmapAssignments {
  return {
    assignments: leads.map((lead) => ({
      roadmapLocation: roadmap.itemsLocation,
      ...lead,
    })),
    assignableMembers,
  }
}

type Answer = RoadmapAssignments | Error | Promise<RoadmapAssignments>

/**
 * An assignments repository (test code only) answering each read with the next of
 * `answers`, the last for good, and each write as `overrides` say, else as done.
 */
export function createTestAssignmentsRepository(
  answers: readonly Answer[],
  overrides: Partial<
    Pick<RoadmapAssignmentsRepository, "assignLead" | "unassignLead">
  > = {},
) {
  let read = 0
  const listAssignments = vi.fn((): Promise<RoadmapAssignments> => {
    const answer = answers[Math.min(read, answers.length - 1)]
    read += 1
    if (answer === undefined) throw new Error("No answer given")
    if (answer instanceof Error) return Promise.reject(answer)
    return answer instanceof Promise ? answer : Promise.resolve(answer)
  })
  const assignLead = vi.fn<RoadmapAssignmentsRepository["assignLead"]>(
    overrides.assignLead ?? (() => Promise.resolve({ status: "assigned" })),
  )
  const unassignLead = vi.fn<RoadmapAssignmentsRepository["unassignLead"]>(
    overrides.unassignLead ?? (() => Promise.resolve({ status: "unassigned" })),
  )
  const repository: RoadmapAssignmentsRepository = {
    listAssignments,
    assignLead,
    unassignLead,
  }
  return { repository, listAssignments, assignLead, unassignLead }
}
