import {
  type ErrorCode,
  zMembersResponse,
  zMemberResponse,
  zMemberRemovedResponse,
  zRolesResponse,
  zInvitationsResponse,
  zIssuedInvitationResponse,
  zRevokedInvitationResponse,
  type CreateInvitationRequest,
  type MemberResponse,
} from "@roadmaps/api-types"

import type {
  InvitationOutcome,
  NewInvitation,
  RevokeOutcome,
} from "@/domain/members/invitation"
import type {
  Member,
  RemovalOutcome,
  RoleChangeOutcome,
} from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { accessRefusal } from "@/lib/errors"

import type { ApiHttpClient } from "./api-http-client"
import { refusalByCode, settleWrite } from "./settle-write"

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
 * Settles a member or invitation write to its answer, `unconfirmed` or the status
 * `refusals` names. A replay refused for permission, or finding nothing, rejects as it
 * was: the person's own change may have landed and ended their access, which the page
 * finds by checking the session (STY-113 D8, D20).
 */
async function settleMemberWrite<T, Refusal extends string>(
  send: (idempotencyKey: string) => Promise<T>,
  refusals: Partial<Record<ErrorCode, Refusal>>,
): Promise<
  { status: "answered"; answer: T } | { status: "unconfirmed" | Refusal }
> {
  const settled = await settleWrite(send, refusalByCode(refusals))
  if (settled.status === "answered") return settled
  if (settled.status === "refused") return { status: settled.refusal }
  if (accessRefusal(settled.error)) throw settled.error
  return { status: "unconfirmed" }
}

/**
 * One tenant's members on the API (STY-113 D10): lists them, with the management
 * details the API answers only to a member who may manage members (STY-176), lists its
 * roles and invitations, creates, reissues or revokes an invitation (STY-179, STY-113)
 * and changes a member's role or removes them (STY-111).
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

  async revokeInvitation(id: string): Promise<RevokeOutcome> {
    const path = `${this.#tenantPath}/invitations/${encodeURIComponent(id)}/revoke`
    const { status } = await settleMemberWrite(
      (idempotencyKey) =>
        this.#http.post(path, zRevokedInvitationResponse, { idempotencyKey }),
      { "invitation.not_pending": "notPending" } as const,
    )
    return { status: status === "answered" ? "revoked" : status }
  }

  async changeMemberRole(
    personId: string,
    roleId: string,
  ): Promise<RoleChangeOutcome> {
    const outcome = await settleMemberWrite(
      (idempotencyKey) =>
        this.#http.patch(this.#memberPath(personId), zMemberResponse, {
          idempotencyKey,
          body: { roleId },
        }),
      {
        "member.last_admin": "lastAdmin",
        "member.role_not_found": "roleMissing",
      } as const,
    )
    return outcome.status === "answered"
      ? { status: "changed", member: toMember(outcome.answer) }
      : { status: outcome.status }
  }

  async removeMember(personId: string): Promise<RemovalOutcome> {
    const { status } = await settleMemberWrite(
      (idempotencyKey) =>
        this.#http.delete(this.#memberPath(personId), zMemberRemovedResponse, {
          idempotencyKey,
        }),
      { "member.last_admin": "lastAdmin" } as const,
    )
    return { status: status === "answered" ? "removed" : status }
  }

  #memberPath(personId: string) {
    return `${this.#tenantPath}/members/${encodeURIComponent(personId)}`
  }

  async #issue(
    path: string,
    body?: CreateInvitationRequest,
  ): Promise<InvitationOutcome> {
    const outcome = await settleMemberWrite(
      (idempotencyKey) =>
        this.#http.post(path, zIssuedInvitationResponse, {
          idempotencyKey,
          body,
        }),
      {
        "invitation.email_domain_not_allowed": "domain",
        "invitation.already_pending": "alreadyPending",
        "invitation.pending_limit_reached": "limit",
        "invitation.not_pending": "notPending",
        "invitation.role_not_found": "roleMissing",
        "auth.provider_not_enabled": "providerDisabled",
      } as const,
    )
    if (outcome.status !== "answered") return { status: outcome.status }
    const {
      invitation: { id, email, roleId, status, expiresAt },
      token,
    } = outcome.answer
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
  }
}
