import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type {
  AssignOutcome,
  RoadmapAssignments,
  UnassignOutcome,
} from "./roadmap-assignments"

/**
 * The application's view of a tenant's roadmap assignments (ADR-002, STY-168 D5), bound
 * to one tenant. It rejects with an `AppError` for every data-source failure, except
 * cancellation via `signal`, which rejects with the signal's abort reason. Each write
 * repeats a lost answer once under the same key and resolves with what it came to, a
 * refusal it names included (D6).
 */
export interface RoadmapAssignmentsRepository {
  /** Every active assignment in the tenant, and who may be assigned (STY-177). */
  listAssignments(options?: RepositoryReadOptions): Promise<RoadmapAssignments>
  /** Makes `personId` a lead of `roadmap`; already one is done too. */
  assignLead(
    roadmap: Pick<Roadmap, "itemsLocation">,
    personId: string,
  ): Promise<AssignOutcome>
  /** Ends `personId`'s assignment to `roadmap`, and what it let them keep there. */
  unassignLead(
    roadmap: Pick<Roadmap, "itemsLocation">,
    personId: string,
  ): Promise<UnassignOutcome>
}
