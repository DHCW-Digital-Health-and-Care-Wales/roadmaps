import {
  zInvitationsResponse,
  zMembersResponse,
  zRolesResponse,
  type ListedInvitationResponse,
  type MeResponse,
} from "@roadmaps/api-types"

import {
  DHCW_ADMIN_MEMBERSHIP,
  DHCW_MEMBERSHIP,
  VIEWER_ROLE,
  type FakeMember,
} from "./people"

const DHCW_ROLES = [
  {
    ...DHCW_ADMIN_MEMBERSHIP.role,
    permissions: [...DHCW_ADMIN_MEMBERSHIP.permissions],
  },
  {
    ...DHCW_MEMBERSHIP.role,
    permissions: [...DHCW_MEMBERSHIP.permissions],
  },
  { ...VIEWER_ROLE, permissions: [] },
]

/** Whether `memberships` grants `members:manage` in `tenantSlug`. */
export function managesMembers(
  memberships: MeResponse["memberships"],
  tenantSlug: string,
): boolean {
  return memberships.some(
    (membership) =>
      membership.tenantSlug === tenantSlug &&
      membership.permissions.includes("members:manage"),
  )
}

/**
 * The tenant's members (STY-176), with their management details only for a signed-in
 * person whose role there holds `members:manage`.
 */
export function readMembersList(
  members: readonly FakeMember[],
  manages: boolean,
): unknown {
  return zMembersResponse.parse({
    members: members.map(({ managed, ...member }) => ({
      ...member,
      management: manages ? managed : null,
    })),
  })
}

function managedRead(
  manages: boolean,
  violations: string[],
  build: () => unknown,
): unknown {
  if (!manages) {
    violations.push("a management read without permission")
    return null
  }
  return build()
}

/** The tenant's invitations, answered only to a person who may manage members. */
export function readInvitationsList(
  invitations: readonly ListedInvitationResponse[],
  manages: boolean,
  violations: string[],
): unknown {
  return managedRead(manages, violations, () =>
    zInvitationsResponse.parse({ invitations: [...invitations] }),
  )
}

/** The tenant's roles, answered only to a person who may manage members. */
export function readRolesList(manages: boolean, violations: string[]): unknown {
  return managedRead(manages, violations, () =>
    zRolesResponse.parse({ roles: DHCW_ROLES }),
  )
}
