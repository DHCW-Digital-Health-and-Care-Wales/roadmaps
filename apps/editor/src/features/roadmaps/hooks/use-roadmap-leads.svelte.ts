import type { RefetchOptions } from "@tanstack/svelte-query"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import {
  leadsForRoadmap,
  reconcileLeads,
  type Lead,
} from "@/domain/assignments/roadmap-assignments"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useRoadmapAssignments } from "@/features/assignments/assignment-queries.svelte.ts"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import { useSessionCheck } from "@/features/auth/use-session-check.svelte.ts"
import { useTenantPermission } from "@/features/auth/use-tenant-permission.svelte.ts"
import type { AppError } from "@/lib/errors"

import { useRoadmapScope } from "../roadmap-scope.svelte.ts"
import { useLeadsCheck } from "./use-leads-check.svelte.ts"
import { useRoadmapsProblem } from "./use-roadmaps-problem.svelte.ts"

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
  roadmap: Roadmap | (() => Roadmap),
  listFetching: boolean | (() => boolean),
): RoadmapLeads {
  const getRoadmap = typeof roadmap === "function" ? roadmap : () => roadmap
  const getListFetching =
    typeof listFetching === "function" ? listFetching : () => listFetching

  const scope = useRoadmapScope()
  const assignments = useRoadmapAssignments(() => scope.current)
  const auth = useAuth()
  const canManageAll = useTenantPermission(
    () => scope.current,
    "assignments:manage",
  )
  const mayLead = useTenantPermission(() => scope.current, "roadmaps:edit")
  const editsAny = useTenantPermission(() => scope.current, "roadmaps:edit-any")
  const problem = useRoadmapsProblem(() => assignments.query.error)

  const connected = $derived(auth.state.status === "connected")
  const personId = $derived(heldApiSessionOf(auth.state)?.personId ?? null)

  const all = $derived(
    assignments.query.data &&
      leadsForRoadmap(assignments.query.data, getRoadmap()),
  )
  const named = $derived(
    all?.some((lead) => lead.personId === personId) ?? false,
  )
  const reconciled = $derived(
    all &&
      reconcileLeads(all, getRoadmap().canEdit, {
        personId,
        editsAny: editsAny.current,
      }),
  )
  const stale = $derived(reconciled?.disagrees ?? false)
  const unchecked = useLeadsCheck(
    () => (stale ? [getRoadmap().id] : []),
    () => scope.current,
  )
  const checking = $derived(unchecked.current.size > 0)

  const isAssignedLead = $derived(
    getRoadmap().canEdit && mayLead.current && named,
  )
  const claimsManagement = $derived(canManageAll.current || isAssignedLead)
  // The API tells who may be assigned only to a member who may manage leads: while it
  // doesn't, the person manages none, and a live session is checked again.
  const withheld = $derived(
    claimsManagement && assignments.query.data?.assignableMembers === null,
  )

  useSessionCheck(() => ({
    due: connected && withheld,
    answeredAt: assignments.query.dataUpdatedAt,
    failedAt: assignments.query.errorUpdatedAt,
  }))

  return {
    get available() {
      return assignments.available
    },
    get leads() {
      return reconciled?.leads
    },
    get loading() {
      return (
        assignments.available &&
        (assignments.query.isLoading ||
          checking ||
          (stale && (getListFetching() || assignments.query.isFetching)))
      )
    },
    get problem() {
      return problem.current?.kind === "unauthenticated"
        ? null
        : problem.current
    },
    get fetching() {
      return assignments.query.isFetching
    },
    refetch: (options) => {
      if (assignments.available) void assignments.query.refetch(options)
    },
    get personId() {
      return personId
    },
    get mayLead() {
      return mayLead.current
    },
    get canManageLeads() {
      return assignments.available && claimsManagement && !withheld
    },
    get manageAll() {
      return canManageAll.current
    },
    get assignable() {
      return assignments.query.data?.assignableMembers
    },
  }
}
