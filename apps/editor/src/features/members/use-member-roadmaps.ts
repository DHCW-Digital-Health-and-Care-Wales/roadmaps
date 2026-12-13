import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef } from "react"

import type { Member } from "@/domain/members/member"
import {
  assignmentKeysFor,
  useRoadmapAssignments,
} from "@/features/assignments/assignment-queries"
import { useAuth } from "@/features/auth/use-auth"
import { useSessionCheck } from "@/features/auth/use-session-check"
import {
  JOIN_READ,
  roadmapKeysFor,
} from "@/features/roadmaps/hooks/roadmap-queries"
import { useRoadmaps } from "@/features/roadmaps/hooks/use-roadmaps"
import { useRoadmapsProblem } from "@/features/roadmaps/hooks/use-roadmaps-problem"
import { useLanguage } from "@/i18n"
import { isAppError, type AppError } from "@/lib/errors"

import {
  assignedRoadmapsOf,
  namesUnlistedRoadmap,
  type AssignedRoadmaps,
} from "./assigned-roadmaps"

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
}

/** Whether the API refused a read: the person's access may have changed. */
function refused(error: Error | null) {
  return (
    isAppError(error) &&
    (error.kind === "forbidden" || error.kind === "not-found")
  )
}

/**
 * Who leads which roadmaps, for the Members page (STY-182, STY-169 D8, D11), from the
 * tenant's assignments and roadmaps reads, the same reads a roadmap's page shares. Never
 * blocks the page: a cell loads while either read does, and shows not known once one
 * fails. Where the assignments name a roadmap the roadmaps read lacks, the roadmaps are
 * read again, once for each assignments answer, so the two reads can't loop. A refused
 * read checks the session again (STY-113 D15); an expired one (401) is the query
 * client's, which ends the session.
 */
export function useMemberRoadmaps(tenantSlug: string): MemberRoadmaps {
  const { available, query: assignments } = useRoadmapAssignments(tenantSlug)
  const roadmaps = useRoadmaps()
  const language = useLanguage()
  const connected = useAuth().state.status === "connected"
  const queryClient = useQueryClient()

  const unlisted =
    assignments.data !== undefined &&
    roadmaps.data !== undefined &&
    namesUnlistedRoadmap(assignments.data, roadmaps.data)
  const healedAtRef = useRef<number | null>(null)
  useEffect(() => {
    if (!unlisted || healedAtRef.current === assignments.dataUpdatedAt) return
    healedAtRef.current = assignments.dataUpdatedAt
    void queryClient.invalidateQueries({
      queryKey: roadmapKeysFor(tenantSlug).list(),
    })
  }, [unlisted, assignments.dataUpdatedAt, queryClient, tenantSlug])

  useSessionCheck(
    connected && (refused(assignments.error) || refused(roadmaps.error)),
    assignments.dataUpdatedAt + roadmaps.dataUpdatedAt,
    assignments.errorUpdatedAt + roadmaps.errorUpdatedAt,
  )

  const assignmentsProblem = useRoadmapsProblem(assignments.error)
  const roadmapsProblem = useRoadmapsProblem(roadmaps.error)
  const problem = [assignmentsProblem, roadmapsProblem].find(
    (each) => each !== null && each.kind !== "unauthenticated",
  )
  const unread = (read: { isPending: boolean; fetchStatus: string }) =>
    read.isPending && read.fetchStatus === "fetching"
  const reads = {
    assignments: assignments.data,
    roadmaps: roadmaps.data,
    loading: unread(assignments) || unread(roadmaps),
    failed: assignments.isLoadingError || roadmaps.isLoadingError,
    healing: unlisted && roadmaps.isFetching,
    language,
  }

  const retry = useCallback(() => {
    void queryClient.refetchQueries(
      { queryKey: assignmentKeysFor(tenantSlug), type: "active" },
      JOIN_READ,
    )
    void queryClient.refetchQueries(
      { queryKey: roadmapKeysFor(tenantSlug).list(), type: "active" },
      JOIN_READ,
    )
  }, [queryClient, tenantSlug])

  return {
    available,
    of: (member) => assignedRoadmapsOf(member, reads),
    problem: problem ?? null,
    retry,
    fetching: assignments.isFetching || roadmaps.isFetching,
  }
}
