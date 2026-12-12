import { zRoadmapAssignmentsResponse } from "@roadmaps/api-types"

import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type { ApiHttpClient } from "./api-http-client"

export interface ApiRoadmapAssignmentsRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose assignments it reads, for good. */
  tenantSlug: string
}

/**
 * One tenant's roadmap assignments on the API (STY-168 D5): the single tenant-wide read
 * (STY-177), each roadmap named by the API's id for it, which a listed `Roadmap` holds
 * as `itemsLocation`.
 */
export class ApiRoadmapAssignmentsRepository implements RoadmapAssignmentsRepository {
  readonly #http: ApiHttpClient
  /** The tenant's own path, its slug one encoded segment. */
  readonly #tenantPath: string

  constructor({ http, tenantSlug }: ApiRoadmapAssignmentsRepositoryOptions) {
    this.#http = http
    this.#tenantPath = `/tenants/${encodeURIComponent(tenantSlug)}`
  }

  async listAssignments({ signal }: RepositoryReadOptions = {}) {
    const { assignments, assignableMembers } = await this.#http.get(
      `${this.#tenantPath}/roadmap-assignments`,
      zRoadmapAssignmentsResponse,
      { signal },
    )
    return {
      assignments: assignments.map(({ roadmapId, personId, displayName }) => ({
        roadmapLocation: roadmapId,
        personId,
        displayName,
      })),
      assignableMembers,
    }
  }
}
