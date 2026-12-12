import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type { RoadmapAssignments } from "./roadmap-assignments"

/**
 * The application's view of a tenant's roadmap assignments (ADR-002, STY-168 D5), bound
 * to one tenant. It rejects with an `AppError` for every data-source failure, except
 * cancellation via `signal`, which rejects with the signal's abort reason.
 */
export interface RoadmapAssignmentsRepository {
  /** Every active assignment in the tenant, and who may be assigned (STY-177). */
  listAssignments(options?: RepositoryReadOptions): Promise<RoadmapAssignments>
}
