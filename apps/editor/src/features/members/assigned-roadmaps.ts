import {
  locationsForPerson,
  roadmapsForPerson,
  type RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { Member } from "@/domain/members/member"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { titleOrder } from "@/features/roadmaps/title-order"

/**
 * What a member's `Assigned roadmaps` cell shows (STY-169 D8, D11): every roadmap, as an
 * Admin edits all without assignments; read-only, for a Viewer; still loading; not
 * known, as a read failed or a custom role leads none; none yet, for a member who may
 * lead roadmaps; or the roadmaps they lead, by title.
 */
export type AssignedRoadmaps =
  | { readonly kind: "all" | "readOnly" | "loading" | "notLeading" }
  | { readonly kind: "unknown"; readonly why: "failed" | "none" }
  | { readonly kind: "roadmaps"; readonly roadmaps: readonly Roadmap[] }

/** The reads a cell is worked out from, as they stand. */
export interface AssignmentReads {
  /** The tenant's assignments, if read. */
  readonly assignments: RoadmapAssignments | undefined
  /** The tenant's roadmaps, if read. */
  readonly roadmaps: readonly Roadmap[] | undefined
  /** Either read is under way with nothing read yet. */
  readonly loading: boolean
  /** Either read failed with nothing read. */
  readonly failed: boolean
  /** The roadmaps are being read again, as the assignments name one they lack. */
  readonly healing: boolean
  readonly language: ContentLanguage
}

function mayLeadRoadmaps(
  member: Member,
  assignableMembers: RoadmapAssignments["assignableMembers"],
): boolean {
  if (assignableMembers === null)
    return member.role.systemKey === "product_lead"
  return assignableMembers.some(({ personId }) => personId === member.personId)
}

function unledRoadmapsOf(
  member: Member,
  assignableMembers: RoadmapAssignments["assignableMembers"],
): AssignedRoadmaps {
  if (mayLeadRoadmaps(member, assignableMembers)) return { kind: "notLeading" }
  if (member.role.systemKey === "viewer") return { kind: "readOnly" }
  return { kind: "unknown", why: "none" }
}

/**
 * The cell of `member` from the reads. Whether a member may lead roadmaps comes from who
 * the API says may be assigned, and from the role's shipped key only where the API
 * doesn't say (`assignableMembers === null`, as to a Viewer). A member's assignments are
 * counted as the API lists them, so a roadmap missing from an older roadmaps read never
 * shows as leading none: it loads while the roadmaps are read again, then shows the
 * roadmaps found, or not known.
 */
export function assignedRoadmapsOf(
  member: Member,
  reads: AssignmentReads,
): AssignedRoadmaps {
  const { systemKey } = member.role
  if (systemKey === "admin") return { kind: "all" }
  const { assignments, roadmaps } = reads
  if (reads.loading) return { kind: "loading" }
  if (reads.failed || assignments === undefined) {
    return systemKey === "viewer"
      ? { kind: "readOnly" }
      : { kind: "unknown", why: "failed" }
  }
  const assigned = locationsForPerson(assignments, member.personId).size
  if (assigned === 0)
    return unledRoadmapsOf(member, assignments.assignableMembers)
  if (roadmaps === undefined) return { kind: "unknown", why: "failed" }
  const led = roadmapsForPerson(assignments, roadmaps, member.personId)
  if (led.length < assigned && reads.healing) return { kind: "loading" }
  if (led.length === 0) return { kind: "unknown", why: "failed" }
  return {
    kind: "roadmaps",
    roadmaps: led.sort(titleOrder(reads.language)),
  }
}

/** Whether the assignments name a roadmap the roadmaps read lacks. */
export function namesUnlistedRoadmap(
  assignments: RoadmapAssignments,
  roadmaps: readonly Roadmap[],
): boolean {
  const listed = new Set(roadmaps.map(({ itemsLocation }) => itemsLocation))
  return assignments.assignments.some(
    ({ roadmapLocation }) => !listed.has(roadmapLocation),
  )
}
