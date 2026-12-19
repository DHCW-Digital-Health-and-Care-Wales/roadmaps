import { linkOptions, useParams } from "@tanstack/react-router"

import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"

/**
 * The tenant whose workspace the page is in (API mode, ADR-019 Option 14): the one in the
 * URL, or, on a page outside any (`/account`), the person's first, in the API's order
 * (STY-109 D2). `null` in Sheets mode, or with no tenant.
 */
export function useWorkspaceTenant(): TenantMembership | null {
  const { mode, state } = useAuth()
  const urlSlug = useParams({
    strict: false,
    select: (params) => params.tenantSlug,
  })
  if (mode !== "api") return null
  const memberships = heldApiSessionOf(state)?.memberships ?? []
  return (
    memberships.find((each) => each.tenantSlug === urlSlug) ??
    memberships[0] ??
    null
  )
}

/** A Sheets mode workspace's pages: its flat routes. */
const sheetsLinks = {
  home: linkOptions({ to: "/" }),
  families: linkOptions({ to: "/families" }),
  roadmap: (roadmapId: string) =>
    linkOptions({ to: "/roadmaps/$roadmapId", params: { roadmapId } }),
}

/**
 * A tenant's workspace's pages, under `/$tenantSlug` (STY-109 D3, D12), including
 * API-only tenant routes (`members`, STY-113 D18; `snapshot`, STY-229 S2) that Sheets
 * mode has none of. Within the current workspace, link through `useWorkspaceLinks()`
 * (narrowing API-only routes with `"<route>" in links`). Use `tenantLinks(tenantSlug)`
 * when naming another tenant (as Account names each membership's, STY-170 D22) or on a
 * page that already holds its route's slug.
 */
export function tenantLinks(tenantSlug: string) {
  return {
    home: linkOptions({ to: "/$tenantSlug", params: { tenantSlug } }),
    families: linkOptions({
      to: "/$tenantSlug/families",
      params: { tenantSlug },
    }),
    members: linkOptions({
      to: "/$tenantSlug/members",
      params: { tenantSlug },
    }),
    roadmap: (roadmapId: string) =>
      linkOptions({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug, roadmapId },
      }),
    snapshot: (roadmapId: string, snapshotId: string) =>
      linkOptions({
        to: "/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId",
        params: { tenantSlug, roadmapId, snapshotId },
      }),
  }
}

export type WorkspaceLinks = typeof sheetsLinks | ReturnType<typeof tenantLinks>

/**
 * Where the workspace's links lead, by mode: Sheets mode's flat routes, or the page's
 * tenant's. Spread one onto a `Link`, or pass it to `navigate`.
 */
export function useWorkspaceLinks(): WorkspaceLinks {
  const tenantSlug = useWorkspaceTenant()?.tenantSlug
  return tenantSlug === undefined ? sheetsLinks : tenantLinks(tenantSlug)
}
