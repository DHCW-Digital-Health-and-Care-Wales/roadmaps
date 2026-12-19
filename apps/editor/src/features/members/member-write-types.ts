import type { QueryClient } from "@tanstack/react-query"

import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { TenantMembership } from "@/domain/auth/api-session"
import type { ApiAuthClient } from "@/domain/auth/auth-client"
import type { Invitation, MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { MembersRepository } from "@/domain/members/members-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { HeldState } from "@/features/roadmaps/editing/held-state"
import type { WriteStart } from "@/features/roadmaps/write-hold/write-hold-context"

import type { AssignmentsProblem } from "./assignment-writes"
import type { MembersKeys } from "./members-queries"

/** Changing `member`'s role from `from` (its permissions, when the roles read has them). */
export interface RoleChange {
  readonly member: Member
  readonly role: MemberRole
  readonly from: MemberRole | undefined
}

/**
 * A change to one member or invitation: revoking an invitation (dismissing it once
 * expired), saving `Manage member` (STY-169 D7), or removing a member. A save changes
 * the member's role, unless `role` is `null`, then assigns and unassigns roadmaps, each
 * in the order given.
 */
export type MemberChange =
  | { readonly kind: "revoke"; readonly invitation: Invitation }
  | {
      readonly kind: "access"
      readonly member: Member
      readonly role: MemberRole | null
      readonly from: MemberRole | undefined
      readonly assign: readonly Roadmap[]
      readonly unassign: readonly Roadmap[]
    }
  | { readonly kind: "remove"; readonly member: Member }

/** What the page says once a change has settled, until dismissed or the next change. */
export type MemberNotice =
  | {
      readonly kind: "revoked" | "dismissed" | "notPending" | "invitationGone"
      readonly email: string
    }
  | {
      readonly kind: "roleChanged"
      readonly name: string
      readonly role: MemberRole
      readonly self: boolean
    }
  /** A save that assigned or unassigned roadmaps, and changed the role unless `null`. */
  | {
      readonly kind: "assignmentsSaved"
      readonly name: string
      readonly role: MemberRole | null
      readonly self: boolean
    }
  | { readonly kind: "removed" | "memberGone"; readonly name: string }
  | {
      readonly kind:
        | "unconfirmed"
        | "refresh"
        | "roleUnconfirmed"
        | "dismissFailed"
        | "interrupted"
    }

/**
 * Why the open panel or question stays open: the write failed, the session ended under
 * it, the chosen role has gone, a role change no answer confirmed held back a save's
 * assignment writes (`unconfirmed`), or an assignment write stopped a save. `lastAdmin`
 * replaces it with the 1C2 question.
 */
export type MemberProblem =
  | "failed"
  | "interrupted"
  | "roleMissing"
  | "lastAdmin"
  | "unconfirmed"
  | AssignmentsProblem

/** What a change came to: a page notice, a problem for its panel, or neither. */
export interface MemberChangeResult {
  readonly notice?: MemberNotice
  readonly problem?: MemberProblem
}

/** What a change binds when it starts (D11). */
export interface Bound {
  readonly tenantSlug: string
  readonly organisation: TenantMembership["name"]
  readonly keys: MembersKeys
  readonly repository: MembersRepository
  /** The tenant's assignments, which a save assigns and unassigns through. */
  readonly assignments: RoadmapAssignmentsRepository | null
  readonly scope: WriteStart
  /** The change is to the signed-in person's own membership. */
  readonly self: boolean
}

/** A save's role change that landed, and the member as it answered. */
export interface ChangedRole {
  readonly change: RoleChange
  readonly member: Member
}

/** Session-wide capabilities the settlement helpers use without binding them onto mutation variables. */
export interface MemberWriteDeps {
  readonly client: QueryClient
  readonly refuse: (keys: MembersKeys) => void
  readonly auth: ApiAuthClient
  readonly heldState: Pick<HeldState, "noteLeaving">
}
