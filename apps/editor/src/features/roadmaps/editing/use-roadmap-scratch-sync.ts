import type { RefetchOptions } from "@tanstack/react-query"
import { useQueryClient } from "@tanstack/react-query"
import { use, useEffect, useRef, useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { AuthContext } from "@/features/auth/auth-context"
import { useAuth } from "@/features/auth/use-auth"

import { JOIN_READ } from "../hooks/roadmap-queries"
import { recheckRoadmapAccess } from "../hooks/use-roadmap-write-scope"
import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope"
import { type EditingHold, NO_EDITING_HOLD } from "./editing-hold-context"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"
import { editingHoldReason } from "./scratch-sync-policy"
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
  readonly listFetching: boolean
  readonly listError: boolean
  readonly items: readonly RoadmapItem[] | undefined
  readonly itemsFetching: boolean
  readonly itemsError: boolean
  readonly refetchList: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<Roadmap | null>>
  readonly refetchItems: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<RoadmapItem[]>>
}

function runMountSync(
  controller: ScratchSyncController,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): void {
  if (!roadmap.canEdit || controller.getSnapshot().phase === "forbidden") {
    void controller.syncAccess(roadmap, items)
  } else {
    void controller.hydrate(roadmap, items)
  }
}

function deriveEditingHold(
  controller: ScratchSyncController | null,
  snapshot: ScratchSyncSnapshot | null,
  canEdit: boolean,
  awaitingFreshReads: boolean,
  readFailed: boolean,
): EditingHold {
  if (controller === null || snapshot === null || !canEdit) {
    return NO_EDITING_HOLD
  }
  if (awaitingFreshReads) {
    return { held: true, reason: readFailed ? "load-failed" : "loading" }
  }
  const reason = editingHoldReason(snapshot.phase, canEdit)
  return reason === null ? NO_EDITING_HOLD : { held: true, reason }
}

/**
 * Connects `RoadmapView` to the roadmap's per-`(tenant, roadmap)` `ScratchSyncController`
 * in API mode (STY-186 S1, D4, D5, D8, D12, D14): awaits fresh roadmap and items reads
 * before destructive hydration/reconciliation on mount or remount, never reads
 * `GET …/scratch` when `!canEdit`, reacts to mid-session `canEdit` flips and detach
 * re-hydration (e.g. Tenant Admin self-unassignment), refetches access/list on `403`/`404`
 * and `staleCacheAfterUnconfirmedSave`, and coordinates `More → Refresh` and `1A3`
 * `Load latest`. No-op in Google Sheets mode (`controller === null`).
 */
export function useRoadmapScratchSync({
  roadmap,
  listFetching,
  listError,
  items,
  itemsFetching,
  itemsError,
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
  // Remember whether items were already cached when this view mounted: if so, await fresh
  // roadmap + items reads before hydrating/reconciling so edits to newly saved items are
  // never misclassified as orphans against stale cache (S1, D8).
  const [hadCachedItemsOnMount] = useState(() => items !== undefined)
  const [remountReady, setRemountReady] = useState(false)

  const startedRef = useRef(false)
  const prevCanEditRef = useRef<boolean | null>(null)
  const prevPhaseRef = useRef(snapshot?.phase ?? null)
  const prevStaleCacheRef = useRef(
    snapshot?.staleCacheAfterUnconfirmedSave ?? false,
  )

  const awaitingFreshReads = hadCachedItemsOnMount && !remountReady
  const readFailed = listError || itemsError

  // Mount hydration / remount version check (only against fresh reads), mid-session
  // `canEdit` flips, and re-hydration after a detach while edit access still holds.
  useEffect(() => {
    if (!controller || !connected || items === undefined) return
    let cancelled = false

    if (!startedRef.current) {
      if (!roadmap.canEdit) {
        if (listFetching) return
        startedRef.current = true
        prevCanEditRef.current = false
        void controller.syncAccess(roadmap, items)
        return
      }
      if (hadCachedItemsOnMount && !remountReady) {
        if (readFailed && !listFetching && !itemsFetching) return
        void Promise.all([
          refetchList(JOIN_READ),
          refetchItems(JOIN_READ),
        ]).then(([listResult, itemsResult]) => {
          if (cancelled) return
          if (listResult.isError || itemsResult.isError) return
          const freshRoadmap = listResult.data
          const freshItems = itemsResult.data
          if (!freshRoadmap || !freshItems) return
          startedRef.current = true
          prevCanEditRef.current = roadmap.canEdit
          if (freshRoadmap.canEdit) setRemountReady(true)
          runMountSync(controller, freshRoadmap, freshItems)
        })
        return () => {
          cancelled = true
        }
      }
      if (listFetching || itemsFetching || readFailed) return
      startedRef.current = true
      prevCanEditRef.current = roadmap.canEdit
      runMountSync(controller, roadmap, items)
      return
    }

    if (prevCanEditRef.current !== roadmap.canEdit) {
      prevCanEditRef.current = roadmap.canEdit
      void controller.syncAccess(roadmap, items)
      return
    }

    // Re-hydrate after an external detach (such as a Tenant Admin self-unassigning while
    // retaining `roadmaps:edit-any`) once the fresh list/items reads settle.
    if (
      snapshot?.phase === "idle" &&
      roadmap.canEdit &&
      !listFetching &&
      !itemsFetching &&
      !readFailed
    ) {
      void controller.hydrate(roadmap, items)
    }
    return undefined
  }, [
    controller,
    connected,
    roadmap,
    items,
    listFetching,
    itemsFetching,
    readFailed,
    hadCachedItemsOnMount,
    remountReady,
    snapshot?.phase,
    refetchList,
    refetchItems,
  ])

  // Edge-triggered refetches on 403 access loss (S5), 404 retirement and consumed
  // unconfirmed Save (D14). Save/Publish 403s already run `useRoadmapWriteSettlement`.
  useEffect(() => {
    const phase = snapshot?.phase ?? null
    const prevPhase = prevPhaseRef.current
    prevPhaseRef.current = phase

    if (controller === null) return

    if (
      phase === "forbidden" &&
      prevPhase !== "forbidden" &&
      prevPhase !== "saving" &&
      roadmap.canEdit
    ) {
      void queryClient.invalidateQueries({ queryKey: keys.list() })
      void Promise.all(recheckRoadmapAccess(queryClient, auth, tenantSlug))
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

    startedRef.current = true
    if (hadCachedItemsOnMount && !remountReady) setRemountReady(true)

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
    editingHold: deriveEditingHold(
      controller,
      snapshot,
      roadmap.canEdit,
      awaitingFreshReads,
      readFailed,
    ),
    refreshing,
    loadingLatest,
    refresh,
    loadLatest,
  }
}
