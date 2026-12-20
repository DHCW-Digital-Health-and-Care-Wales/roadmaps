import {
  zInvitationsResponse,
  zMembersResponse,
  zRoadmapAssignmentsResponse,
  zRolesResponse,
  type ListedInvitationResponse,
  type MeResponse,
  type RoadmapResponse,
} from "@roadmaps/api-types"

import {
  CARYS,
  DHCW_ADMIN_MEMBERSHIP,
  DHCW_MEMBERSHIP,
  GARETH,
  VIEWER_ROLE,
  type FakeMember,
  type FakePerson,
} from "./people"
import { NHS_WALES_APP } from "./roadmaps"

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

/**
 * The tenant's assignments (STY-177), by roadmap slug then name: Carys leads each
 * roadmap she may edit (none `readOnly` lists), Gareth the NHS Wales App, and anyone
 * else who may be assigned (`addUnassignedLead`) none.
 * Who may be assigned only to a person whose role there may manage assignments or edit
 * roadmaps, `null` to anyone else.
 */
export function readRoadmapAssignments(
  roadmaps: readonly RoadmapResponse[],
  leads: readonly FakePerson[],
  memberships: MeResponse["memberships"],
  tenantSlug: string,
): unknown {
  const permissions =
    memberships.find((membership) => membership.tenantSlug === tenantSlug)
      ?.permissions ?? []
  return zRoadmapAssignmentsResponse.parse({
    assignments: [...roadmaps]
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .flatMap((roadmap) =>
        [CARYS, GARETH]
          .filter((lead) =>
            lead === CARYS ? roadmap.canEdit : roadmap.id === NHS_WALES_APP,
          )
          .map(({ personId, displayName }) => ({
            roadmapId: roadmap.id,
            personId,
            displayName,
          })),
      ),
    assignableMembers:
      permissions.includes("assignments:manage") ||
      permissions.includes("roadmaps:edit")
        ? leads.map(({ personId, displayName }) => ({ personId, displayName }))
        : null,
  })
}
