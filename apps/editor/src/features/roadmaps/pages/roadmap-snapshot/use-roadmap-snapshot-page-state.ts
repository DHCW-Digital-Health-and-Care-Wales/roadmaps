import { useQueryClient } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"

import { usePendingChanges } from "../../editing/pending-changes-context"
import { useSnapshotExitCleanup } from "../../editing/use-snapshot-return"
import { JOIN_READ } from "../../hooks/roadmap-queries"
import {
  cachedSnapshotMetadata,
  invalidateRoadmapSnapshotLists,
  snapshotKeysFor,
} from "../../hooks/snapshot-queries"
import { useRoadmapSnapshot } from "../../hooks/use-roadmap-snapshot"
import { useRoadmap } from "../../hooks/use-roadmaps"
import { useRoadmapsProblem } from "../../hooks/use-roadmaps-problem"
import { useSnapshotHistoryPanel } from "../../hooks/use-snapshot-history-panel"
import { RoadmapScopeContext } from "../../roadmap-scope"
import { useSnapshotsRepository } from "../../snapshots-repository-context"

export interface LoadedSnapshotStaleAlert {
  readonly subject: "snapshot" | "roadmaps"
  readonly error: AppError
  readonly retrying: boolean
  readonly onRetry: () => void
}

function buildStaleAlert({
  snapshotProblem,
  listProblem,
  snapshotFetching,
  listFetching,
  refetchSnapshot,
  refetchList,
}: {
  readonly snapshotProblem: AppError | null
  readonly listProblem: AppError | null
  readonly snapshotFetching: boolean
  readonly listFetching: boolean
  readonly refetchSnapshot: () => void
  readonly refetchList: () => void
}): LoadedSnapshotStaleAlert | null {
  const error = snapshotProblem ?? listProblem
  if (!error) return null
  return {
    subject: snapshotProblem ? "snapshot" : "roadmaps",
    error,
    retrying:
      (snapshotProblem !== null && snapshotFetching) ||
      (listProblem !== null && listFetching),
    onRetry: () => {
      if (snapshotProblem) refetchSnapshot()
      if (listProblem) refetchList()
    },
  }
}

/**
 * Coordinates the read queries, session/tenant scoping, history-panel state, exit
 * cleanup (`useSnapshotExitCleanup`, clearing the roadmap's held draft-session state —
 * save inputs, return focus, history filter and scroll — when leaving it) and
 * refresh/retry handlers for `RoadmapSnapshotPage` (`STY-229` S2, S6, S8; `STY-188` D14).
 */
export function useRoadmapSnapshotPageState(
  roadmapId: string,
  snapshotId: string,
) {
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const connected = state.status === "connected"
  const personId = heldApiSessionOf(state)?.personId ?? null
  const keys = snapshotKeysFor(personId, tenantSlug)

  const roadmapQuery = useRoadmap(roadmapId)
  const {
    data: roadmap,
    error: listError,
    isFetching: listFetching,
  } = roadmapQuery
  const listProblem = useRoadmapsProblem(listError)
  const removed = usePendingChanges().removed.has(roadmapId)
  const resolvedRoadmap = roadmap && !removed ? roadmap : null

  const snapshotQuery = useRoadmapSnapshot(resolvedRoadmap, snapshotId)
  const snapshotProblem = useRoadmapsProblem(snapshotQuery.error)
  const historyPanel = useSnapshotHistoryPanel(
    tenantSlug,
    roadmapId,
    tenantSlug !== null &&
      snapshotsRepository !== null &&
      resolvedRoadmap !== null,
  )

  useSnapshotExitCleanup(tenantSlug, roadmapId)

  const outcome = snapshotQuery.data
  const loadedSnapshot =
    outcome?.status === "loaded" ? outcome.snapshot : undefined
  // Covers outside API mode (`snapshotsRepository === null`) and unknown/removed
  // roadmaps; `tenantSlug === null` stays in `RoadmapSnapshotPage` so TS narrows it.
  const showsNotFound =
    snapshotsRepository === null ||
    (roadmap === null && !listProblem) ||
    removed

  const unreadableCreatedAt =
    outcome?.status === "unreadable" && resolvedRoadmap !== null
      ? cachedSnapshotMetadata(queryClient, keys, roadmapId, snapshotId)
          ?.createdAt
      : undefined

  const staleAlert = buildStaleAlert({
    snapshotProblem,
    listProblem,
    snapshotFetching: snapshotQuery.isFetching,
    listFetching,
    refetchSnapshot: () => {
      void snapshotQuery.refetch(JOIN_READ)
    },
    refetchList: () => {
      void roadmapQuery.refetch(JOIN_READ)
    },
  })

  return {
    tenantSlug,
    connected,
    roadmap,
    resolvedRoadmap,
    showsNotFound,
    listProblem,
    listFetching,
    roadmapUpdatedAt: roadmapQuery.dataUpdatedAt,
    outcome,
    loadedSnapshot,
    snapshotProblem,
    snapshotFetching: snapshotQuery.isFetching,
    snapshotUpdatedAt: snapshotQuery.dataUpdatedAt,
    unreadableCreatedAt,
    staleAlert,
    historyPanel,
    retryRoadmapList: () => {
      void roadmapQuery.refetch()
    },
    retrySnapshot: () => {
      void snapshotQuery.refetch()
    },
    refreshLoaded: () => {
      void roadmapQuery.refetch(JOIN_READ)
      void snapshotQuery.refetch(JOIN_READ)
      void invalidateRoadmapSnapshotLists(
        queryClient,
        personId,
        tenantSlug,
        roadmapId,
      )
    },
    refetchRoadmap: () => roadmapQuery.refetch(JOIN_READ),
    reopenRefresh: () => {
      void roadmapQuery.refetch(JOIN_READ)
      if (loadedSnapshot !== undefined) {
        void snapshotQuery.refetch(JOIN_READ)
      }
    },
  }
}
