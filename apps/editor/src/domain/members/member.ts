import type { TenantMembership } from "@/domain/auth/api-session"

/**
 * What only a member who may manage members sees of another (ADR-019 Option 9, STY-176):
 * emails as each identity stores them, the most recently signed-in first; the latest
 * sign-in of any, epoch ms, or `null` before the first; and whether the person is
 * disabled, so cannot sign in.
 */
export interface MemberManagement {
  readonly emails: readonly string[]
  readonly lastSignInAt: number | null
  readonly disabled: boolean
}

/**
 * An active member of a tenant (STY-176): every member sees their name and role;
 * `management` is `null` unless the API answered a member who may manage members.
 */
export interface Member {
  readonly personId: string
  readonly displayName: string
  readonly role: TenantMembership["role"]
  readonly management: MemberManagement | null
}
