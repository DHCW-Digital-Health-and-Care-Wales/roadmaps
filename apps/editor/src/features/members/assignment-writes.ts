import type {
  AssignOutcome,
  UnassignOutcome,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { isAppError, type AppErrorKind } from "@/lib/errors"

/** Why an assignment write stopped a save (STY-168 D6, STY-169 D7). */
type AssignmentFailure =
  "failed" | "unconfirmed" | "notEligible" | "notFound" | "forbidden"

/**
 * A save whose assignment writes stopped at `failed`, after the role change (`role`, or
 * `null` with none) and the writes in `saved` landed (D7).
 */
export interface AssignmentsProblem {
  readonly kind: "assignments"
  readonly role: MemberRole | null
  readonly saved: {
    readonly assign: readonly Roadmap[]
    readonly unassign: readonly Roadmap[]
  }
  readonly failed: {
    readonly roadmap: Roadmap
    readonly write: "assign" | "unassign"
    readonly why: AssignmentFailure
  }
}

/** How far a save's assignment writes got, and the one that stopped them, if any. */
export interface AssignmentsWritten {
  readonly saved: AssignmentsProblem["saved"]
  readonly failed: AssignmentsProblem["failed"] | null
}

/** What stopped an assignment write, from its outcome or the error it rejected with. */
const FAILURE_OF: Partial<
  Record<
    AssignOutcome["status"] | UnassignOutcome["status"] | AppErrorKind,
    AssignmentFailure
  >
> = {
  "not-eligible": "notEligible",
  "not-found": "notFound",
  unconfirmed: "unconfirmed",
  forbidden: "forbidden",
}

/**
 * Assigns `member` to each roadmap of `assign`, then unassigns them from each of
 * `unassign`, in turn, while `letGo` says the write's start holds, stopping at the first
 * that doesn't land (D7), telling `onSaved` of each that does. A 401 rejects, after `onUnauthenticated`, so the query client
 * hears it; any other error stops the writes as that write's failure.
 */
export async function writeAssignments({
  repository,
  member,
  assign,
  unassign,
  letGo,
  onSaved,
  onUnauthenticated,
}: {
  repository: RoadmapAssignmentsRepository | null
  member: Member
  assign: readonly Roadmap[]
  unassign: readonly Roadmap[]
  letGo: () => boolean
  onSaved: (write: "assign" | "unassign", roadmap: Roadmap) => void
  onUnauthenticated: () => void
}): Promise<AssignmentsWritten> {
  const saved = { assign: [] as Roadmap[], unassign: [] as Roadmap[] }
  const steps = [
    ...assign.map((roadmap) => ["assign", roadmap] as const),
    ...unassign.map((roadmap) => ["unassign", roadmap] as const),
  ]
  for (const [write, roadmap] of steps) {
    if (letGo()) break
    let why: AssignmentFailure | null
    try {
      why = await writeAssignment(repository, write, roadmap, member)
    } catch (error) {
      if (!isAppError(error)) throw error
      if (error.kind === "unauthenticated") {
        onUnauthenticated()
        throw error
      }
      why = FAILURE_OF[error.kind] ?? "failed"
    }
    if (why) return { saved, failed: { roadmap, write, why } }
    saved[write].push(roadmap)
    onSaved(write, roadmap)
  }
  return { saved, failed: null }
}

async function writeAssignment(
  repository: RoadmapAssignmentsRepository | null,
  write: "assign" | "unassign",
  roadmap: Roadmap,
  member: Member,
): Promise<AssignmentFailure | null> {
  if (!repository) return "failed"
  const { status } =
    write === "assign"
      ? await repository.assignLead(roadmap, member.personId)
      : await repository.unassignLead(roadmap, member.personId)
  return status === "assigned" || status === "unassigned"
    ? null
    : (FAILURE_OF[status] ?? "failed")
}
