import type { TFunction } from "i18next"

import type { TenantMembership } from "@/domain/auth/api-session"

/** The roles API mode ships with, by their system key, in the API's order (STY-109 D19). */
export const SHIPPED_ROLES = ["admin", "product_lead", "viewer"] as const
type ShippedRole = (typeof SHIPPED_ROLES)[number]

/** A membership's role, or the one an invitation offers (STY-112 D15). */
type Role = Pick<TenantMembership["role"], "name" | "systemKey">

/** The shipped role `role` is, if any. */
export function shippedRole({ systemKey }: Role): ShippedRole | undefined {
  return SHIPPED_ROLES.find((each) => each === systemKey)
}

/** A role's name: a shipped one's in the interface's language, any other's as named. */
export function roleName(role: Role, t: TFunction): string {
  const shipped = shippedRole(role)
  return shipped ? t(`account.roles.${shipped}.name`) : role.name
}

/** What a shipped role lets a member do, in one line; none for any other role. */
export function roleSummary(role: Role, t: TFunction): string | undefined {
  const shipped = shippedRole(role)
  return shipped ? t(`account.roles.${shipped}.summary`) : undefined
}
