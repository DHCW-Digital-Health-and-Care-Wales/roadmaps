import type { RefetchOptions } from "@tanstack/react-query"
import { useQueryClient } from "@tanstack/react-query"
import { use, useEffect, useRef, useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { AuthContext } from "@/features/auth/auth-context"
import { useAuth } from "@/features/auth/use-auth"

import { JOIN_READ } from "../hooks/roadmap-queries"
import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope"
import { type EditingHold, NO_EDITING_HOLD } from "./editing-hold-context"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

export interface RoadmapScratchSync {
  readonly controller: ScratchSyncController | null
  readonly snapshot: ScratchSyncSnapshot | null
  readonly editingHold: EditingHold
  readonly refreshing: boolean
  readonly loadingLatest: boolean
  /** Checks `GET …/scratch` after `refetchList` and `refetchItems` settle (`More → Refresh`, D12). */
  readonly refresh: () => Promise<void>
  /** Refetches roadmap + items, then runs `controller.loadLatest` (`1A3`, D3, D12). */
  readonly loadLatest: () => Promise<void>
}

interface RefetchResult<T> {
  readonly isError: boolean
  readonly data?: T | undefined
}

export interface UseRoadmapScratchSyncOptions {
  readonly roadmap: Roadmap
  readonly items: readonly RoadmapItem[] | undefined
  readonly refetchList: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<Roadmap | null>>
  readonly refetchItems: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<RoadmapItem[]>>
}

function editingHoldOf(
  controller: ScratchSyncController | null,
  snapshot: ScratchSyncSnapshot | null,
  canEdit: boolean,
): EditingHold {
  if (controller === null || snapshot === null || !canEdit) {
    return NO_EDITING_HOLD
  }
  switch (snapshot.phase) {
    case "idle":
    case "loading":
      return { held: true, reason: "loading" }
    case "load-failed":
      return { held: true, reason: "load-failed" }
    case "stale-conflict":
      return { held: true, reason: "stale-conflict" }
    case "unreadable":
      return { held: true, reason: "unreadable" }
    default:
      return NO_EDITING_HOLD
  }
}

/**
 * Connects `RoadmapView` to the roadmap's per-`(tenant, roadmap)` `ScratchSyncController`
 * in API mode (STY-186 S1, D4, D5, D8, D12, D14): hydrates once per tab (and compares
 * versions on remount), never reads `GET …/scratch` when `!canEdit`, reacts to
 * mid-session `canEdit` flips, refetches access/list on `403`/`404` and
 * `staleCacheAfterUnconfirmedSave`, and coordinates `More → Refresh` and `1A3`
 * `Load latest`. No-op in Google Sheets mode (`controller === null`).
 */
export function useRoadmapScratchSync({
  roadmap,
  items,
  refetchList,
  refetchItems,
}: UseRoadmapScratchSyncOptions): RoadmapScratchSync {
  const controller = useScratchSyncController(roadmap.id)
  const snapshot = useScratchSyncSnapshot(controller)
  const connected = useAuth().state.status === "connected"
  const tenantSlug = useRoadmapScope()
  const keys = useRoadmapKeys()
  const queryClient = useQueryClient()
  const auth = use(AuthContext)

  const [refreshing, setRefreshing] = useState(false)
  const [loadingLatest, setLoadingLatest] = useState(false)

  const startedRef = useRef(false)
  const prevCanEditRef = useRef<boolean | null>(null)
  const prevPhaseRef = useRef(snapshot?.phase ?? null)
  const prevStaleCacheRef = useRef(
    snapshot?.staleCacheAfterUnconfirmedSave ?? false,
  )

  // Initial mount hydration (or version check on remount) and mid-session `canEdit` flips.
  useEffect(() => {
    if (!controller || !connected || items === undefined) return
    if (!startedRef.current) {
      startedRef.current = true
      prevCanEditRef.current = roadmap.canEdit
      if (!roadmap.canEdit || controller.getSnapshot().phase === "forbidden") {
        void controller.syncAccess(roadmap, items)
      } else {
        void controller.hydrate(roadmap, items)
      }
      return
    }
    if (prevCanEditRef.current !== roadmap.canEdit) {
      prevCanEditRef.current = roadmap.canEdit
      void controller.syncAccess(roadmap, items)
    }
  }, [controller, connected, roadmap, items])

  // Edge-triggered refetches on 403 access loss (S5), 404 retirement and consumed
  // unconfirmed Save (D14).
  useEffect(() => {
    const phase = snapshot?.phase ?? null
    const prevPhase = prevPhaseRef.current
    prevPhaseRef.current = phase

    if (controller === null) return

    if (phase === "forbidden" && prevPhase !== "forbidden" && roadmap.canEdit) {
      void queryClient.invalidateQueries({ queryKey: keys.list() })
      if (tenantSlug !== null) {
        void queryClient.invalidateQueries({
          queryKey: assignmentKeysFor(tenantSlug),
        })
      }
      if (auth?.mode === "api") void auth.refreshSession()
    } else if (phase === "not-found" && prevPhase !== "not-found") {
      void queryClient.invalidateQueries({ queryKey: keys.list() })
    }
  }, [
    controller,
    snapshot?.phase,
    roadmap.canEdit,
    queryClient,
    keys,
    tenantSlug,
    auth,
  ])

  useEffect(() => {
    const stale = snapshot?.staleCacheAfterUnconfirmedSave ?? false
    const wasStale = prevStaleCacheRef.current
    prevStaleCacheRef.current = stale
    if (controller === null || !stale || wasStale) return
    void refetchList(JOIN_READ)
    void refetchItems(JOIN_READ)
  }, [
    controller,
    snapshot?.staleCacheAfterUnconfirmedSave,
    refetchList,
    refetchItems,
  ])

  const refresh = async () => {
    const [listResult, itemsResult] = await Promise.all([
      refetchList(JOIN_READ),
      refetchItems(JOIN_READ),
    ])
    if (controller === null) return
    if (listResult.isError || itemsResult.isError) return
    const freshRoadmap = listResult.data
    const freshItems = itemsResult.data
    if (!freshRoadmap || !freshItems) return

    setRefreshing(true)
    try {
      if (
        !freshRoadmap.canEdit ||
        controller.getSnapshot().phase === "forbidden"
      ) {
        await controller.syncAccess(freshRoadmap, freshItems)
      } else {
        await controller.refresh(freshRoadmap, freshItems)
      }
    } finally {
      setRefreshing(false)
    }
  }

  const loadLatest = async () => {
    if (controller === null || loadingLatest) return
    setLoadingLatest(true)
    try {
      const [listResult, itemsResult] = await Promise.all([
        refetchList(JOIN_READ),
        refetchItems(JOIN_READ),
      ])
      if (listResult.isError || itemsResult.isError) return
      const freshRoadmap = listResult.data
      const freshItems = itemsResult.data
      if (!freshRoadmap || !freshItems) return
      await controller.loadLatest(freshRoadmap, freshItems)
    } finally {
      setLoadingLatest(false)
    }
  }

  return {
    controller,
    snapshot,
    editingHold: editingHoldOf(controller, snapshot, roadmap.canEdit),
    refreshing,
    loadingLatest,
    refresh,
    loadLatest,
  }
}
