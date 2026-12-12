import type { TFunction } from "i18next"

import type { Member } from "@/domain/members/member"
import { SHIPPED_ROLES, shippedRole } from "@/features/auth/role-name"

/** How many of the listed members hold one role. */
export interface RoleCount {
  readonly role: Member["role"]
  readonly count: number
}

/** A role's place in the summary: the shipped roles in their order, then the rest. */
function rank(role: Member["role"]): number {
  const shipped = shippedRole(role)
  return shipped === undefined
    ? SHIPPED_ROLES.length
    : SHIPPED_ROLES.indexOf(shipped)
}

function sortName({ name }: Member["role"]): string {
  return name.trim().toLowerCase()
}

/**
 * How many members hold each role held, for the directory's summary line: the shipped
 * roles first, in the API's order, then any other by trimmed, case-folded name, then id,
 * as the API orders roles (STY-176).
 */
export function countRoles(members: readonly Member[]): RoleCount[] {
  const counts = new Map<string, RoleCount>()
  for (const { role } of members) {
    counts.set(role.id, { role, count: (counts.get(role.id)?.count ?? 0) + 1 })
  }
  return [...counts.values()].sort(
    (a, b) =>
      rank(a.role) - rank(b.role) ||
      sortName(a.role).localeCompare(sortName(b.role)) ||
      a.role.id.localeCompare(b.role.id),
  )
}

/** The role counts in words: "2 Admins, 3 Product leads, 1 Viewer". */
export function roleCountsText(counts: readonly RoleCount[], t: TFunction) {
  return counts
    .map(({ role, count }) => {
      const shipped = shippedRole(role)
      return shipped === undefined
        ? t("members.customRoleCount", { name: role.name.trim(), count })
        : t(`members.roleCount.${shipped}`, { count })
    })
    .join(", ")
}
