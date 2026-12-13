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
import { refusedRead, useSessionCheck } from "@/features/auth/use-session-check"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"
import type { AppError } from "@/lib/errors"

import { RoadmapScopeContext } from "../roadmap-scope"
import { JOIN_READ } from "./roadmap-queries"
import { useLeadsCheck } from "./use-leads-check"
import { useRoadmaps } from "./use-roadmaps"
import { useRoadmapsProblem } from "./use-roadmaps-problem"

/** What a roadmap card's `Assigned leads` line shows (STY-170 S2, S4). */
export type CardLeads =
  /** Being read, or checked again, with none to show yet: a skeleton. */
  | { readonly kind: "loading" }
  /** As read, in the API's order, the reader to be marked among them. */
  | {
      readonly kind: "read"
      readonly leads: readonly Lead[]
      readonly personId: string | null
    }
  /** Not read, as the first read failed or none ran: no line. */
  | { readonly kind: "unread" }

/** The assignments beside the roadmaps, where the scope has them. */
interface ListedLeads {
  /** What `roadmap`'s card shows of its leads. */
  readonly of: (roadmap: Roadmap) => CardLeads
  /**
   * Why the assignments couldn't be read, but an expired session; never while the
   * roadmaps have a problem of their own, which is the one shown.
   */
  readonly problem: AppError | null
  /** The assignments are being read. */
  readonly fetching: boolean
  /** Reads them again, joining a read under way. */
  readonly retry: () => void
}

export interface RoadmapsWithLeads {
  /** The roadmaps, as last read. */
  readonly roadmaps: Roadmap[] | undefined
  /** Why the roadmaps may not be current, an expired session included. */
  readonly problem: AppError | null
  /** The roadmaps are being read. */
  readonly fetching: boolean
  /** Reads the roadmaps again, joining a read under way. */
  readonly retry: () => void
  /** Reads both again (Refresh), joining reads under way. */
  readonly refresh: () => void
  /** Either is being read. */
  readonly refreshing: boolean
  /** The roadmaps' leads; `null` where the scope has no assignments (Sheets mode). */
  readonly leads: ListedLeads | null
}

/**
 * The roadmap list's two reads (STY-170 S2, S4): the roadmaps, and the tenant's
 * assignments, which name each card's leads. A card's leads load while the assignments
 * are first read, and claim none once that read fails. Where a roadmap's `canEdit` and
 * its leads disagree about the reader, either way (`reconcileLeads`, D22), both are read
 * again, once for each roadmap until they agree (`useLeadsCheck`), its card loading
 * meanwhile; past that, the card names the leads as read, never the reader on a roadmap
 * they may not change, and what the reader may edit stays the roadmap's `canEdit`. A
 * refused read of either checks the session again (STY-113 D15).
 */
export function useRoadmapsWithLeads(): RoadmapsWithLeads {
  const tenantSlug = use(RoadmapScopeContext)
  const roadmaps = useRoadmaps()
  const { available, query: assignments } = useRoadmapAssignments(tenantSlug)
  const { state } = useAuth()
  const connected = state.status === "connected"
  const personId = heldApiSessionOf(state)?.personId ?? null
  const editsAny = useTenantPermission(tenantSlug, "roadmaps:edit-any")

  useSessionCheck(
    connected &&
      (refusedRead(roadmaps.error) || refusedRead(assignments.error)),
    roadmaps.dataUpdatedAt + assignments.dataUpdatedAt,
    roadmaps.errorUpdatedAt + assignments.errorUpdatedAt,
  )
  const problem = useRoadmapsProblem(roadmaps.error)
  const leadsProblem = useRoadmapsProblem(assignments.error)

  const assigned = assignments.data
  const reconciled = new Map(
    assigned && roadmaps.data
      ? roadmaps.data.map((roadmap) => [
          roadmap.id,
          reconcileLeads(leadsForRoadmap(assigned, roadmap), roadmap.canEdit, {
            personId,
            editsAny,
          }),
        ])
      : [],
  )
  const disagreeing = [...reconciled]
    .filter(([, each]) => each.disagrees)
    .map(([id]) => id)
  const unchecked = useLeadsCheck(disagreeing, tenantSlug)
  const reading = roadmaps.isFetching || assignments.isFetching

  const of = (roadmap: Roadmap): CardLeads => {
    const each = reconciled.get(roadmap.id)
    if (each === undefined) {
      return assignments.isPending && assignments.fetchStatus === "fetching"
        ? { kind: "loading" }
        : { kind: "unread" }
    }
    if (each.disagrees && (unchecked.has(roadmap.id) || reading)) {
      return { kind: "loading" }
    }
    return { kind: "read", leads: each.leads, personId }
  }

  const retryRoadmaps = () => {
    void roadmaps.refetch(JOIN_READ)
  }
  const retryLeads = () => {
    if (available) void assignments.refetch(JOIN_READ)
  }
  return {
    roadmaps: roadmaps.data,
    problem,
    fetching: roadmaps.isFetching,
    retry: retryRoadmaps,
    refresh: () => {
      retryRoadmaps()
      retryLeads()
    },
    refreshing: roadmaps.isFetching || (available && assignments.isFetching),
    leads: available
      ? {
          of,
          problem: problem === null ? leadsProblem : null,
          fetching: assignments.isFetching,
          retry: retryLeads,
        }
      : null,
  }
}
