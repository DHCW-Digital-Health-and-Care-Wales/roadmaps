import type { Permission } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"

import { useAuth } from "./use-auth"

/**
 * Whether the person may do `permission` in `tenantSlug` (ADR-019), so a page offers
 * only what the API would allow. Always in Sheets mode, which has no roles. In API mode,
 * when the session the tab holds gives that tenant's membership the permission: an
 * expired session's included, so what a page offers stays put until the person signs in
 * again. `false` outside any tenant. The API checks every call itself (ADR-019
 * _Enforcement_); this never stands in for that.
 */
export function useTenantPermission(
  tenantSlug: string | null,
  permission: Permission,
): boolean {
  const { mode, state } = useAuth()
  if (mode === "sheets") return true
  const membership = heldApiSessionOf(state)?.memberships.find(
    (each) => each.tenantSlug === tenantSlug,
  )
  return membership?.permissions.includes(permission) ?? false
}
