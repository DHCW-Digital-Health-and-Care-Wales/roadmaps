import type { AccessRefusal } from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { isAppError, type AppError } from "@/lib/errors"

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
  /** The refusal `failed` met, if any, that calls for the person's access to be checked. */
  readonly refused?: AccessRefusal | undefined
}

/** What stopped a save's assignment write. */
interface StoppedWrite {
  readonly why: AssignmentFailure
  /** The refusal, if any, that calls for the person's own access to be checked. */
  readonly refused?: AccessRefusal | undefined
}

const FAILED: StoppedWrite = { why: "failed" }
const FORBIDDEN: StoppedWrite = { why: "forbidden", refused: "forbidden" }
const NOT_FOUND: StoppedWrite = { why: "notFound", refused: "not-found" }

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
    let stopped: StoppedWrite | null
    try {
      stopped = await writeAssignment(repository, write, roadmap, member)
    } catch (error) {
      if (!isAppError(error)) throw error
      if (error.kind === "unauthenticated") {
        onUnauthenticated()
        throw error
      }
      stopped = stoppedBy(error)
    }
    if (stopped) {
      const { why, refused } = stopped
      return { saved, failed: { roadmap, write, why }, refused }
    }
    saved[write].push(roadmap)
    onSaved(write, roadmap)
  }
  return { saved, failed: null }
}

/** Sends one write: `null` once it landed, else what stopped it. */
async function writeAssignment(
  repository: RoadmapAssignmentsRepository | null,
  write: "assign" | "unassign",
  roadmap: Roadmap,
  member: Member,
): Promise<StoppedWrite | null> {
  if (!repository) return FAILED
  const outcome =
    write === "assign"
      ? await repository.assignLead(roadmap, member.personId)
      : await repository.unassignLead(roadmap, member.personId)
  switch (outcome.status) {
    case "assigned":
    case "unassigned":
      return null
    case "not-eligible":
      return { why: "notEligible" }
    case "not-found":
      return NOT_FOUND
    case "unconfirmed":
      return { why: "unconfirmed", refused: outcome.replayRefused }
  }
}

/** What stopped an assignment write that rejected. */
function stoppedBy({ kind }: AppError): StoppedWrite {
  if (kind === "forbidden") return FORBIDDEN
  return kind === "not-found" ? NOT_FOUND : FAILED
}
