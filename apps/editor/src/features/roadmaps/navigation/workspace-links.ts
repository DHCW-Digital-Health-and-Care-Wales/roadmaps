import { linkOptions, useParams } from "@tanstack/react-router"

import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"
import type { FilterAddress } from "@/features/search/filters"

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
 * API-only tenant routes (`members`, STY-113 D18; `member`, STY-327; `snapshot`,
 * STY-229 S2; `comparison`, STY-278; `snapshotComparison`, STY-286; `item`, STY-315;
 * `search`, STY-320) that Sheets mode has none of. Within the current workspace, link through
 * `useWorkspaceLinks()` (narrowing API-only routes with `"<route>" in links`). Use
 * `tenantLinks(tenantSlug)` when naming another tenant (as Account names each
 * membership's, STY-170 D22) or on a page that already holds its route's slug.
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
    /** One of the tenant's members, whom that page goes to (STY-327). */
    member: (personId: string) =>
      linkOptions({
        to: "/$tenantSlug/members/$personId",
        params: { tenantSlug, personId },
      }),
    roadmap: (roadmapId: string) =>
      linkOptions({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug, roadmapId },
      }),
    /** One of the roadmap's items, which its page goes to (STY-315). */
    item: (roadmapId: string, itemId: string) =>
      linkOptions({
        to: "/$tenantSlug/roadmaps/$roadmapId/items/$itemId",
        params: { tenantSlug, roadmapId, itemId },
      }),
    /** The results of searching the tenant for `words`, if any, with `filters` (STY-322). */
    search: (words: string, filters: FilterAddress = {}) =>
      linkOptions({
        to: "/$tenantSlug/search",
        params: { tenantSlug },
        search: { ...(words !== "" && { q: words }), ...filters },
      }),
    snapshot: (roadmapId: string, snapshotId: string) =>
      linkOptions({
        to: "/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId",
        params: { tenantSlug, roadmapId, snapshotId },
      }),
    /**
     * Two saved versions compared, started from the shared draft, which its address says
     * so that **Stop comparing** goes back there for whoever opens it (STY-278 D2, D7):
     * `snapshotId` is the latest draft as the reader started, `otherSnapshotId` what it is
     * compared with. All of it is in the path, since that is all a sign-in keeps of an
     * address, except for a search's (STY-321).
     */
    comparison: (
      roadmapId: string,
      snapshotId: string,
      otherSnapshotId: string,
    ) =>
      linkOptions({
        to: "/$tenantSlug/roadmaps/$roadmapId/compare/$snapshotId/$otherSnapshotId",
        params: { tenantSlug, roadmapId, snapshotId, otherSnapshotId },
      }),
    /**
     * As `comparison`, but started from the saved version `snapshotId`, where **Stop
     * comparing** goes back to (STY-286 S7).
     */
    snapshotComparison: (
      roadmapId: string,
      snapshotId: string,
      otherSnapshotId: string,
    ) =>
      linkOptions({
        to: "/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId/compare/$otherSnapshotId",
        params: { tenantSlug, roadmapId, snapshotId, otherSnapshotId },
      }),
  }
}

/** Where a comparison was started from, which its address says. */
export type ComparisonStart = "draft" | "savedVersion"

/**
 * Where the controls of a comparison lead, by where it was started: `stop` goes back
 * there, and `comparisonLinkTo` keeps `snapshotId` and changes the other version
 * (STY-278 D7, STY-286 S7, S11).
 */
export function comparisonLinks(
  tenantSlug: string,
  roadmapId: string,
  snapshotId: string,
  startedFrom: ComparisonStart,
) {
  const links = tenantLinks(tenantSlug)
  return startedFrom === "draft"
    ? {
        stop: links.roadmap(roadmapId),
        comparisonLinkTo: (otherSnapshotId: string) =>
          links.comparison(roadmapId, snapshotId, otherSnapshotId),
      }
    : {
        stop: links.snapshot(roadmapId, snapshotId),
        comparisonLinkTo: (otherSnapshotId: string) =>
          links.snapshotComparison(roadmapId, snapshotId, otherSnapshotId),
      }
}

type ComparisonLinks = ReturnType<typeof comparisonLinks>

/** The page a comparison was started from. */
export type ComparisonStop = ComparisonLinks["stop"]

/** The address of a comparison of one version with the version whose ID it is given. */
export type ComparisonLinkTo = ComparisonLinks["comparisonLinkTo"]

export type WorkspaceLinks = typeof sheetsLinks | ReturnType<typeof tenantLinks>

/**
 * Where the workspace's links lead, by mode: Sheets mode's flat routes, or the page's
 * tenant's. Spread one onto a `Link`, or pass it to `navigate`.
 */
export function useWorkspaceLinks(): WorkspaceLinks {
  const tenantSlug = useWorkspaceTenant()?.tenantSlug
  return tenantSlug === undefined ? sheetsLinks : tenantLinks(tenantSlug)
}
