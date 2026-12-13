import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useState } from "react"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  assignmentKeysFor,
  useRoadmapAssignments,
} from "@/features/assignments/assignment-queries"
import { useAuth } from "@/features/auth/use-auth"
import { useSessionCheck } from "@/features/auth/use-session-check"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"
import { JOIN_READ } from "@/features/roadmaps/hooks/roadmap-queries"
import { useRoadmaps } from "@/features/roadmaps/hooks/use-roadmaps"
import { useRoadmapsProblem } from "@/features/roadmaps/hooks/use-roadmaps-problem"
import { useRoadmapKeys } from "@/features/roadmaps/roadmap-scope"
import { useLanguage } from "@/i18n"
import type { AppError } from "@/lib/errors"

import {
  assignedRoadmapsOf,
  namesUnlistedRoadmap,
  type AssignedRoadmaps,
} from "./assigned-roadmaps"
import { refusedRead } from "./use-member-directory"

export interface MemberRoadmaps {
  /** Whether the tenant has assignments to read: API mode, in a tenant. */
  readonly available: boolean
  /** What a member's `Assigned roadmaps` cell shows. */
  readonly of: (member: Member) => AssignedRoadmaps
  /** Why the assignments or the roadmaps couldn't be read, but an expired session. */
  readonly problem: AppError | null
  /** Reads both again, joining a read under way. */
  readonly retry: () => void
  /** Either is being read. */
  readonly fetching: boolean
  /** The tenant's assignments, as last read. */
  readonly assignments: RoadmapAssignments | undefined
  /** The tenant's roadmaps, as last read. */
  readonly roadmaps: readonly Roadmap[] | undefined
  /** Either read is under way with nothing read yet. */
  readonly loading: boolean
  /**
   * The session lets the person manage assignments, and the API, once read, agrees by
   * listing who may be assigned (STY-169 D10): `Manage member` offers its checklist only
   * then.
   */
  readonly managesAssignments: boolean
}

/**
 * Who leads which roadmaps, for the Members page (STY-182, STY-169 D8, D11), from the
 * tenant's assignments and roadmaps reads, the same reads a roadmap's page shares. Never
 * blocks the page: a cell loads while either read does, and shows not known once one
 * fails. Where the assignments name a roadmap the roadmaps read lacks, the roadmaps are
 * read again, once for each assignments answer, so the two reads can't loop, and the
 * cells load until that read settles. A refused
 * read checks the session again (STY-113 D15); an expired one (401) is the query
 * client's, which ends the session. A session claiming `assignments:manage` that the API
 * answers with no one to assign is checked again, once for each answer, as the person's
 * role may have changed (STY-169 D10).
 */
export function useMemberRoadmaps(tenantSlug: string): MemberRoadmaps {
  const { available, query: assignments } = useRoadmapAssignments(tenantSlug)
  const roadmaps = useRoadmaps()
  const language = useLanguage()
  const connected = useAuth().state.status === "connected"
  const claimsAssignments = useTenantPermission(
    tenantSlug,
    "assignments:manage",
  )
  const queryClient = useQueryClient()
  const roadmapKeys = useRoadmapKeys()

  const unlisted =
    assignments.data !== undefined &&
    roadmaps.data !== undefined &&
    namesUnlistedRoadmap(assignments.data, roadmaps.data)
  // The assignments answer whose roadmaps read again has settled.
  const [healedAt, setHealedAt] = useState<number | null>(null)
  const healing = unlisted && healedAt !== assignments.dataUpdatedAt
  useEffect(() => {
    if (!healing) return
    const answer = assignments.dataUpdatedAt
    void queryClient
      .invalidateQueries({ queryKey: roadmapKeys.list() })
      .finally(() => {
        setHealedAt(answer)
      })
  }, [healing, assignments.dataUpdatedAt, queryClient, roadmapKeys])

  useSessionCheck(
    connected &&
      (refusedRead(assignments.error) || refusedRead(roadmaps.error)),
    assignments.dataUpdatedAt + roadmaps.dataUpdatedAt,
    assignments.errorUpdatedAt + roadmaps.errorUpdatedAt,
  )

  const disagrees =
    claimsAssignments && assignments.data?.assignableMembers === null
  useSessionCheck(connected && disagrees, assignments.dataUpdatedAt, 0)

  const assignmentsProblem = useRoadmapsProblem(assignments.error)
  const roadmapsProblem = useRoadmapsProblem(roadmaps.error)
  const problem = [assignmentsProblem, roadmapsProblem].find(
    (each) => each !== null && each.kind !== "unauthenticated",
  )
  const reads = {
    assignments: assignments.data,
    roadmaps: roadmaps.data,
    loading: assignments.isLoading || roadmaps.isLoading,
    failed: assignments.isLoadingError || roadmaps.isLoadingError,
    healing,
    language,
  }

  const retry = useCallback(() => {
    void queryClient.refetchQueries(
      { queryKey: assignmentKeysFor(tenantSlug), type: "active" },
      JOIN_READ,
    )
    void queryClient.refetchQueries(
      { queryKey: roadmapKeys.list(), type: "active" },
      JOIN_READ,
    )
  }, [queryClient, tenantSlug, roadmapKeys])

  return {
    available,
    of: (member) => assignedRoadmapsOf(member, reads),
    problem: problem ?? null,
    retry,
    fetching: assignments.isFetching || roadmaps.isFetching,
    assignments: assignments.data,
    roadmaps: roadmaps.data,
    loading: reads.loading,
    managesAssignments: claimsAssignments && !disagrees,
  }
}
