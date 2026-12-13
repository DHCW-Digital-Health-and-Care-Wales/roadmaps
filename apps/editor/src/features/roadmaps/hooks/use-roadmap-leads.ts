import type { RefetchOptions } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import {
  leadsForRoadmap,
  reconcileLeads,
  type Lead,
} from "@/domain/assignments/roadmap-assignments"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useRoadmapAssignments } from "@/features/assignments/assignment-queries"
import { useAuth } from "@/features/auth/use-auth"
import { useSessionCheck } from "@/features/auth/use-session-check"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"
import type { AppError } from "@/lib/errors"

import { RoadmapScopeContext } from "../roadmap-scope"
import { useLeadsCheck } from "./use-leads-check"
import { useRoadmapsProblem } from "./use-roadmaps-problem"

export interface RoadmapLeads {
  /** Whether the tab's scope has assignments: API mode, in a tenant. */
  readonly available: boolean
  /**
   * The roadmap's assigned leads as last read, in the API's order, or `undefined` until
   * read. While the roadmap is read-only to the person reading, never them.
   */
  readonly leads: readonly Lead[] | undefined
  /** The leads are being read, or checked again, with none to show yet. */
  readonly loading: boolean
  /** Why they couldn't be read, but an expired session, which the page shows once. */
  readonly problem: AppError | null
  /** A read of them is in flight. */
  readonly fetching: boolean
  /** Reads them again, where there are any to read. */
  readonly refetch: (options?: RefetchOptions) => void
  /** The person reading, to mark among the leads. */
  readonly personId: string | null
  /** The person may lead a roadmap (`roadmaps:edit`), so may ask a lead for access. */
  readonly mayLead: boolean
  /**
   * The person may manage this roadmap's leads (STY-168 D9): they manage every
   * roadmap's, or lead this one. Never without assignments to read (Sheets mode), nor
   * while the API's last answer says otherwise, connected or not.
   */
  readonly canManageLeads: boolean
  /** The person manages every roadmap's leads (`assignments:manage`), so may unassign any. */
  readonly manageAll: boolean
  /**
   * Who may be assigned, those already assigned included, as last read: `undefined`
   * until read, `null` where the API doesn't say.
   */
  readonly assignable: readonly Lead[] | null | undefined
}

/**
 * A roadmap's assigned leads on its page (STY-180, STY-168 D9), from the tenant's one
 * assignments read, and what the person reading may do with them, from their
 * permissions and the assignments, never their role's name (ADR-019).
 *
 * The roadmap's `canEdit` and the assignments are separate reads, each up to a minute
 * old, so they can disagree, either way (`reconcileLeads`, STY-170 D22): both are read
 * again, once until they agree, meanwhile showing the leads as loading, and the person
 * is never named as a lead of a roadmap they can't change.
 * Where the person may manage the leads but the API no longer tells them who may be
 * assigned, they manage nothing until it does, even once their session has expired, and
 * a live session is checked again (STY-113 D15).
 */
export function useRoadmapLeads(
  roadmap: Roadmap,
  listFetching: boolean,
): RoadmapLeads {
  const tenantSlug = use(RoadmapScopeContext)
  const { available, query } = useRoadmapAssignments(tenantSlug)
  const { state } = useAuth()
  const connected = state.status === "connected"
  const personId = heldApiSessionOf(state)?.personId ?? null
  const canManageAll = useTenantPermission(tenantSlug, "assignments:manage")
  const mayLead = useTenantPermission(tenantSlug, "roadmaps:edit")
  const editsAny = useTenantPermission(tenantSlug, "roadmaps:edit-any")
  const problem = useRoadmapsProblem(query.error)

  const all = query.data && leadsForRoadmap(query.data, roadmap)
  const named = all?.some((lead) => lead.personId === personId) ?? false
  const reconciled =
    all && reconcileLeads(all, roadmap.canEdit, { personId, editsAny })
  const stale = reconciled?.disagrees ?? false
  const checking = useLeadsCheck(stale ? [roadmap.id] : [], tenantSlug).size > 0
  const leads = reconciled?.leads

  const isAssignedLead = roadmap.canEdit && mayLead && named
  const claimsManagement = canManageAll || isAssignedLead
  // The API tells who may be assigned only to a member who may manage leads: while it
  // doesn't, the person manages none, and a live session is checked again.
  const withheld = claimsManagement && query.data?.assignableMembers === null
  useSessionCheck(
    connected && withheld,
    query.dataUpdatedAt,
    query.errorUpdatedAt,
  )

  const { refetch } = query
  return {
    available,
    leads,
    loading:
      available &&
      ((query.isPending && query.fetchStatus === "fetching") ||
        checking ||
        (stale && (listFetching || query.isFetching))),
    problem: problem?.kind === "unauthenticated" ? null : problem,
    fetching: query.isFetching,
    refetch: (options) => {
      if (available) void refetch(options)
    },
    personId,
    mayLead,
    canManageLeads: available && claimsManagement && !withheld,
    manageAll: canManageAll,
    assignable: query.data?.assignableMembers,
  }
}
