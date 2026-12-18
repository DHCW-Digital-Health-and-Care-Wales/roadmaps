import type { Permission } from "@/domain/auth/api-session"

import type { Member } from "./member"

/**
 * What changing a member's role from one with `from` permissions to one with `to` does
 * beyond the role (STY-113 D14, STY-198 S3), read from the permissions alone, never the
 * roles' names:
 * - `endsAssignments`: losing `roadmaps:edit` ends their roadmap assignments (STY-111 D3);
 * - `deletesPrivateEdits`: losing a way to edit roadmaps they could edit, without gaining
 *   `roadmaps:edit-any`, permanently deletes their saved private edits on roadmaps they
 *   can no longer edit (STY-166, STY-198 S3); keeping `roadmaps:edit` keeps their
 *   assigned roadmaps;
 * - `keepsPrivateEdits`: ending assignments while gaining `roadmaps:edit-any` keeps edit
 *   access and saved private edits on every roadmap (STY-198 S3);
 * - `revokesInvitations`: losing `members:manage` revokes the pending invitations they
 *   sent (STY-111 D10).
 */
export function roleChangeWarnings(
  from: readonly Permission[],
  to: readonly Permission[],
) {
  const loses = (permission: Permission) =>
    from.includes(permission) && !to.includes(permission)
  const endsAssignments = loses("roadmaps:edit")
  const editsAny = to.includes("roadmaps:edit-any")
  return {
    endsAssignments,
    deletesPrivateEdits:
      !editsAny && (loses("roadmaps:edit-any") || endsAssignments),
    keepsPrivateEdits: endsAssignments && editsAny,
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
