import type { Permission } from "@/domain/auth/api-session"

import type { Member } from "./member"

/**
 * What changing a member's role from one with `from` permissions to one with `to` does
 * beyond the role (STY-113 D14), read from the permissions alone, never the roles' names:
 * - `endsAssignments`: losing `roadmaps:edit` ends their roadmap assignments (STY-111 D3);
 * - `unpublishable`: losing a way to edit roadmaps they could edit, without gaining
 *   `roadmaps:edit-any`, leaves their unpublished changes on those roadmaps
 *   unpublishable (STY-166); keeping `roadmaps:edit` keeps their assigned roadmaps;
 * - `revokesInvitations`: losing `members:manage` revokes the pending invitations they
 *   sent (STY-111 D10).
 */
export function roleChangeWarnings(
  from: readonly Permission[],
  to: readonly Permission[],
) {
  const loses = (permission: Permission) =>
    from.includes(permission) && !to.includes(permission)
  return {
    endsAssignments: loses("roadmaps:edit"),
    unpublishable:
      !to.includes("roadmaps:edit-any") &&
      (loses("roadmaps:edit-any") || loses("roadmaps:edit")),
    revokesInvitations: loses("members:manage"),
  }
}

/** Whether a listed member is an Admin whose account can sign in. */
function enabledAdmin({ role, management }: Member) {
  return role.systemKey === "admin" && management?.disabled !== true
}

/**
 * Whether `personId` is the tenant's only enabled Admin, so the API refuses to demote or
 * remove them (`member.last_admin`, STY-111 D8): a disabled Admin counts for nothing, and
 * stays removable (STY-113 D14).
 */
export function soleEnabledAdmin(
  members: readonly Member[],
  personId: string,
): boolean {
  const target = members.find((member) => member.personId === personId)
  return (
    target !== undefined &&
    enabledAdmin(target) &&
    members.filter(enabledAdmin).length <= 1
  )
}
