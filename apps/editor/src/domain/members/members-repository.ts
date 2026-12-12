import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type {
  Invitation,
  MemberRole,
  NewInvitation,
  InvitationOutcome,
  RevokeOutcome,
} from "./invitation"
import type { Member, RemovalOutcome, RoleChangeOutcome } from "./member"

/**
 * The application's view of a tenant's members (ADR-002, STY-113 D10), bound to one
 * tenant. Implementations reject with an `AppError` for every data-source failure,
 * except cancellation via `signal`, which rejects with the signal's abort reason. Each
 * write repeats a lost answer once under the same key and resolves with what it came to,
 * a refusal it names included (STY-113 D11).
 */
export interface MembersRepository {
  /**
   * The tenant's active members, by display name, trimmed and case-folded, then person
   * id: the API's order (STY-176).
   */
  listMembers(options?: RepositoryReadOptions): Promise<Member[]>

  listRoles(options?: RepositoryReadOptions): Promise<MemberRole[]>
  listInvitations(options?: RepositoryReadOptions): Promise<Invitation[]>
  createInvitation(input: NewInvitation): Promise<InvitationOutcome>
  reissueInvitation(id: string): Promise<InvitationOutcome>
  revokeInvitation(id: string): Promise<RevokeOutcome>
  changeMemberRole(personId: string, roleId: string): Promise<RoleChangeOutcome>
  removeMember(personId: string): Promise<RemovalOutcome>
}
