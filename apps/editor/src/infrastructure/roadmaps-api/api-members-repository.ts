import { zMembersResponse, type MemberResponse } from "@roadmaps/api-types"

import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type { ApiHttpClient } from "./api-http-client"

export interface ApiMembersRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose members it reads, for good. */
  tenantSlug: string
}

/** A listed member as the domain's, its latest sign-in as epoch ms (STY-113 D12). */
function toMember({
  personId,
  displayName,
  role,
  management,
}: MemberResponse): Member {
  return {
    personId,
    displayName,
    role,
    management: management && {
      emails: management.emails,
      lastSignInAt:
        management.lastSignInAt === null
          ? null
          : Date.parse(management.lastSignInAt),
      disabled: management.disabled,
    },
  }
}

/**
 * One tenant's members on the API (STY-113 D10): lists them, with the management
 * details the API answers only to a member who may manage members (STY-176).
 */
export class ApiMembersRepository implements MembersRepository {
  readonly #http: ApiHttpClient
  /** The tenant's own path, its slug one encoded segment. */
  readonly #tenantPath: string

  constructor({ http, tenantSlug }: ApiMembersRepositoryOptions) {
    this.#http = http
    this.#tenantPath = `/tenants/${encodeURIComponent(tenantSlug)}`
  }

  async listMembers({ signal }: RepositoryReadOptions = {}) {
    const { members } = await this.#http.get(
      `${this.#tenantPath}/members`,
      zMembersResponse,
      { signal },
    )
    return members.map(toMember)
  }
}
