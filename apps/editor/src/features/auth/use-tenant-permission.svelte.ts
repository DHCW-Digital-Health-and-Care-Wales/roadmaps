import type { Permission } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"

import { useAuth } from "./use-auth.svelte.ts"

export type TenantSlugSource = string | null | (() => string | null)

function readTenantSlug(source: TenantSlugSource): string | null {
  return typeof source === "function" ? source() : source
}

/**
 * Whether the person may do `permission` in `tenantSlug` (ADR-019), so a page offers
 * only what the API would allow. Always in Sheets mode, which has no roles. In API mode,
 * when the session the tab holds gives that tenant's membership the permission: an
 * expired session's included, so what a page offers stays put until the person signs in
 * again. `false` outside any tenant. The API checks every call itself (ADR-019
 * _Enforcement_); this never stands in for that.
 */
export function useTenantPermission(
  tenantSlug: TenantSlugSource,
  permission: Permission,
): { readonly current: boolean } {
  const auth = useAuth()
  return {
    get current() {
      if (auth.mode === "sheets") return true
      const slug = readTenantSlug(tenantSlug)
      const membership = heldApiSessionOf(auth.state)?.memberships.find(
        (each) => each.tenantSlug === slug,
      )
      return membership?.permissions.includes(permission) ?? false
    },
  }
}

/**
 * Whether the person may edit the roadmaps assigned to them in `tenantSlug` but not every
 * roadmap: a Product Lead's role, to whom the roadmap list offers `Assigned to you` and
 * Account lists those roadmaps (STY-170 D6, D19). Never in Sheets mode, whose one role
 * may edit any.
 */
export function useEditsAssignedOnly(tenantSlug: TenantSlugSource): {
  readonly current: boolean
} {
  const edits = useTenantPermission(tenantSlug, "roadmaps:edit")
  const editsAny = useTenantPermission(tenantSlug, "roadmaps:edit-any")
  return {
    get current() {
      return edits.current && !editsAny.current
    },
  }
}
