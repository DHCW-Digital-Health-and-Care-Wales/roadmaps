import { resolve } from "$app/paths"
import { page } from "$app/state"
import type { ResolvedPathname } from "$app/types"
import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"

/**
 * The tenant whose workspace the page is in (API mode, ADR-019 Option 14): the one in the
 * URL (`page.params.tenantSlug`), or, on a page outside any (`/account`), the person's
 * first, in the API's order (STY-109 D2). `null` in Sheets mode, or with no tenant.
 */
export function useWorkspaceTenant(): {
  readonly current: TenantMembership | null
} {
  const auth = useAuth()
  return {
    get current() {
      if (auth.mode !== "api") return null
      const urlSlug = (page.params as Record<string, string | undefined>)
        .tenantSlug
      const memberships = heldApiSessionOf(auth.state)?.memberships ?? []
      return (
        memberships.find((each) => each.tenantSlug === urlSlug) ??
        memberships[0] ??
        null
      )
    },
  }
}

interface SheetsWorkspaceLinks {
  readonly home: ResolvedPathname
  readonly families: ResolvedPathname
  readonly roadmap: (roadmapId: string) => ResolvedPathname
}

export interface TenantWorkspaceLinks extends SheetsWorkspaceLinks {
  readonly members: ResolvedPathname
}

export type WorkspaceLinks = SheetsWorkspaceLinks | TenantWorkspaceLinks

/** A Sheets mode workspace's pages: its flat routes. */
const sheetsLinks: SheetsWorkspaceLinks = {
  home: resolve("/"),
  families: resolve("/families"),
  roadmap: (roadmapId: string) =>
    resolve("/roadmaps/[roadmapId]", { roadmapId }),
}

/**
 * A tenant's workspace's pages, under `/[tenantSlug]` (STY-109 D3, D12), with its members,
 * which Sheets mode has none of (STY-113 D18). A page naming a tenant other than its
 * workspace's, as Account names each membership's (STY-170 D22), links through these.
 */
export function tenantLinks(tenantSlug: string): TenantWorkspaceLinks {
  return {
    home: resolve("/[tenantSlug]", { tenantSlug }),
    families: resolve("/[tenantSlug]/families", { tenantSlug }),
    members: resolve("/[tenantSlug]/members", { tenantSlug }),
    roadmap: (roadmapId: string) =>
      resolve("/[tenantSlug]/roadmaps/[roadmapId]", {
        tenantSlug,
        roadmapId,
      }),
  }
}

/**
 * Where the workspace's links lead, by mode: Sheets mode's flat routes, or the page's
 * tenant's. Every value is resolved through `$app/paths` `resolve()`, so `<a href={...}>`
 * and `goto(...)` stay in hash mode.
 */
export function useWorkspaceLinks(): { readonly current: WorkspaceLinks } {
  const tenant = useWorkspaceTenant()
  const links = $derived(
    tenant.current === null
      ? sheetsLinks
      : tenantLinks(tenant.current.tenantSlug),
  )
  return {
    get current() {
      return links
    },
  }
}
