import {
  type ErrorCode,
  zAssignmentWriteResponse,
  zRoadmapAssignmentsResponse,
} from "@roadmaps/api-types"

import type {
  AssignOutcome,
  UnassignOutcome,
  UnconfirmedAssignment,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { accessRefusal } from "@/lib/errors"

import type { ApiHttpClient } from "./api-http-client"
import { refusalByCode, settleWrite } from "./settle-write"

export interface ApiRoadmapAssignmentsRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose assignments it reads, for good. */
  tenantSlug: string
}

/**
 * Settles an assignment write to `landed`, the status `refusals` names or `unconfirmed`,
 * with the refusal of its replay that calls for the session to be checked (STY-168 D6).
 */
async function settleAssignment<Landed extends string, Refusal extends string>(
  send: (idempotencyKey: string) => Promise<unknown>,
  landed: Landed,
  refusals: Partial<Record<ErrorCode, Refusal>>,
): Promise<{ status: Landed | Refusal } | UnconfirmedAssignment> {
  const settled = await settleWrite(send, refusalByCode(refusals))
  switch (settled.status) {
    case "answered":
      return { status: landed }
    case "refused":
      return { status: settled.refusal }
    case "unconfirmed":
      return {
        status: "unconfirmed",
        replayRefused: accessRefusal(settled.error),
      }
  }
}

/**
 * One tenant's roadmap assignments on the API (STY-168 D5): the single tenant-wide read
 * (STY-177) and the writes to one roadmap's leads (STY-167), each roadmap named by the
 * API's id for it, which a listed `Roadmap` holds as `itemsLocation`. A write is
 * settled by `settleWrite`, off the write hold (D6).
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

  async assignLead(
    roadmap: Pick<Roadmap, "itemsLocation">,
    personId: string,
  ): Promise<AssignOutcome> {
    const path = this.#assignmentPath(roadmap, personId)
    return settleAssignment(
      (idempotencyKey) =>
        this.#http.put(path, zAssignmentWriteResponse, { idempotencyKey }),
      "assigned",
      {
        "assignment.not_eligible": "not-eligible",
        "request.not_found": "not-found",
      } as const,
    )
  }

  async unassignLead(
    roadmap: Pick<Roadmap, "itemsLocation">,
    personId: string,
  ): Promise<UnassignOutcome> {
    const path = this.#assignmentPath(roadmap, personId)
    return settleAssignment(
      (idempotencyKey) =>
        this.#http.delete(path, zAssignmentWriteResponse, { idempotencyKey }),
      "unassigned",
      { "request.not_found": "not-found" } as const,
    )
  }

  #assignmentPath(roadmap: Pick<Roadmap, "itemsLocation">, personId: string) {
    return `${this.#tenantPath}/roadmaps/${encodeURIComponent(roadmap.itemsLocation)}/assignments/${encodeURIComponent(personId)}`
  }
}
