import {
  zMembersResponse,
  zRolesResponse,
  zInvitationsResponse,
  zIssuedInvitationResponse,
  type CreateInvitationRequest,
  type MemberResponse,
} from "@roadmaps/api-types"

import type {
  InvitationOutcome,
  NewInvitation,
} from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import { ApiError } from "./api-error"
import { sendReplayingOnce } from "./send-replaying-once"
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
 * details the API answers only to a member who may manage members (STY-176), and
 * lists its roles and invitations and creates or reissues an invitation (STY-179).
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

  async listRoles({ signal }: RepositoryReadOptions = {}) {
    const { roles } = await this.#http.get(
      `${this.#tenantPath}/roles`,
      zRolesResponse,
      { signal },
    )
    return roles
  }

  async listInvitations({ signal }: RepositoryReadOptions = {}) {
    const { invitations } = await this.#http.get(
      `${this.#tenantPath}/invitations`,
      zInvitationsResponse,
      { signal },
    )
    return invitations.map(
      ({
        id,
        email,
        roleId,
        invitedByKind,
        invitedByDisplayName,
        status,
        expiresAt,
      }) => ({
        id,
        email,
        roleId,
        invitedByKind,
        invitedByDisplayName,
        status,
        expiresAt: Date.parse(expiresAt),
      }),
    )
  }

  createInvitation(input: NewInvitation) {
    return this.#issue(`${this.#tenantPath}/invitations`, input)
  }

  reissueInvitation(id: string) {
    return this.#issue(
      `${this.#tenantPath}/invitations/${encodeURIComponent(id)}/reissue`,
    )
  }

  async #issue(
    path: string,
    body?: CreateInvitationRequest,
  ): Promise<InvitationOutcome> {
    try {
      const result = await sendReplayingOnce((idempotencyKey) =>
        this.#http.post(path, zIssuedInvitationResponse, {
          idempotencyKey,
          body,
        }),
      )
      if (!result.answered) return { status: "unconfirmed" }
      const {
        invitation: { id, email, roleId, status, expiresAt },
        token,
      } = result.answer
      return {
        status: "issued",
        invitation: {
          id,
          email,
          roleId,
          status,
          expiresAt: Date.parse(expiresAt),
        },
        token,
      }
    } catch (error) {
      if (error instanceof ApiError) {
        switch (error.code) {
          case "invitation.email_domain_not_allowed":
            return { status: "domain" }
          case "invitation.already_pending":
            return { status: "alreadyPending" }
          case "invitation.pending_limit_reached":
            return { status: "limit" }
          case "invitation.not_pending":
            return { status: "notPending" }
          case "invitation.role_not_found":
            return { status: "roleMissing" }
          case "auth.provider_not_enabled":
            return { status: "providerDisabled" }
        }
      }
      throw error
    }
  }
}
