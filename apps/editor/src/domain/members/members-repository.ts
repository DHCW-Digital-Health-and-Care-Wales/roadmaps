import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type {
  Invitation,
  MemberRole,
  NewInvitation,
  InvitationOutcome,
} from "./invitation"
import type { Member } from "./member"

/**
 * The application's view of a tenant's members (ADR-002, STY-113 D10), bound to one
 * tenant. Implementations reject with an `AppError` for every data-source failure,
 * except cancellation via `signal`, which rejects with the signal's abort reason.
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
}
