import { useQueryClient, type RefetchOptions } from "@tanstack/react-query"
import { use, useEffect, useEffectEvent, useRef, useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { AuthContext } from "@/features/auth/auth-context"
import { useAuth } from "@/features/auth/use-auth"

import { invalidateTags, JOIN_READ } from "../hooks/roadmap-queries"
import { recheckRoadmapAccess } from "../hooks/use-roadmap-write-scope"
import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope"
import { type EditingHold, NO_EDITING_HOLD } from "./editing-hold-context"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"
import {
  editingHoldReason,
  holdsDiscard,
  holdsPublish,
} from "./scratch-sync-policy"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

export interface RoadmapScratchSync {
  readonly controller: ScratchSyncController | null
  readonly snapshot: ScratchSyncSnapshot | null
  readonly editingHold: EditingHold
  /**
   * The check this view makes of the reader's private edits as it opens has answered, or
   * can't be made because a read it needs failed: items stay where they are drawn.
   */
  readonly opened: boolean
  /** Single source of truth for whether scratch sync holds Publish / Save / Publish roadmap. */
  readonly publishHeld: boolean
  /** Single source of truth for whether scratch sync holds ordinary Discard. */
  readonly discardHeld: boolean
  readonly refreshing: boolean
  readonly loadingLatest: boolean
  /** Checks `GET …/scratch` after `refetchList` and `refetchItems` settle (`Manage → Refresh`, D12). */
  readonly refresh: () => Promise<void>
  /** Refetches roadmap + items, then runs `controller.loadLatest` (`1A3`, D3, D12). */
  readonly loadLatest: () => Promise<void>
}

interface RefetchResult<T> {
  readonly isError: boolean
  readonly data?: T | undefined
}

export interface UseRoadmapScratchSyncOptions {
  readonly refetchList: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<Roadmap | null>>
  readonly refetchItems: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<RoadmapItem[]>>
  readonly roadmap: Roadmap
  readonly listFetching: boolean
  readonly listError: boolean
  readonly items: readonly RoadmapItem[] | undefined
  readonly itemsFetching: boolean
  readonly itemsError: boolean
}

async function readFreshRoadmap(
  refetchList: UseRoadmapScratchSyncOptions["refetchList"],
  refetchItems: UseRoadmapScratchSyncOptions["refetchItems"],
): Promise<{
  readonly roadmap: Roadmap
  readonly items: readonly RoadmapItem[]
} | null> {
  const [listResult, itemsResult] = await Promise.all([
    refetchList(JOIN_READ),
    refetchItems(JOIN_READ),
  ])
  if (listResult.isError || itemsResult.isError) return null
  const freshRoadmap = listResult.data
  const freshItems = itemsResult.data
  if (!freshRoadmap || !freshItems) return null
  return { roadmap: freshRoadmap, items: freshItems }
}

function syncWithController(
  controller: ScratchSyncController,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
  step: "hydrate" | "refresh" | "access",
): Promise<void> {
  if (
    step === "access" ||
    !roadmap.canEdit ||
    controller.getSnapshot().phase === "forbidden"
  ) {
    return controller.syncAccess(roadmap, items)
  }
  return step === "refresh"
    ? controller.refresh(roadmap, items)
    : controller.hydrate(roadmap, items)
}

function deriveEditingHold(
  controller: ScratchSyncController | null,
  snapshot: ScratchSyncSnapshot | null,
  canEdit: boolean,
  needsFreshRead: boolean,
  readFailed: boolean,
): EditingHold {
  if (controller === null || snapshot === null || !canEdit) {
    return NO_EDITING_HOLD
  }
  if (needsFreshRead) {
    return { held: true, reason: readFailed ? "load-failed" : "loading" }
  }
  const reason = editingHoldReason(snapshot.phase, canEdit)
  return reason === null ? NO_EDITING_HOLD : { held: true, reason }
}

/**
 * Connects `RoadmapView` to the roadmap's per-`(tenant, roadmap)` `ScratchSyncController`
 * in API mode (STY-186 S1, D4, D5, D8, D12, D14): awaits fresh roadmap and items reads
 * before destructive hydration/reconciliation on remount (or access restoration after a
 * cached read-only remount), never reads `GET …/scratch` when `!canEdit`, reacts to
 * mid-session `canEdit` flips and detach re-hydration (e.g. Tenant Admin
 * self-unassignment), refetches access/list on `403`/`404` and
 * `staleCacheAfterUnconfirmedSave`, and coordinates `Manage → Refresh` and `1A3`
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
  const phase = snapshot?.phase ?? null

  const [loadingLatest, setLoadingLatest] = useState(false)

  const [refreshing, setRefreshing] = useState(false)
  // Remember whether items were already cached when this view mounted: if so, await one
  // fresh roadmap + items read before hydrating/reconciling so edits to newly saved items
  // are never misclassified as orphans against stale cache (S1, D8).
  const [needsFreshRead, setNeedsFreshRead] = useState(
    () => items !== undefined,
  )
  const [freshReadFailed, setFreshReadFailed] = useState(false)
  const [firstSyncDone, setFirstSyncDone] = useState(false)

  const mountedRef = useRef(true)
  const connectedRef = useRef(connected)
  const controllerRef = useRef(controller)
  const freshReadControllerRef = useRef<ScratchSyncController | null>(null)
  const startedRef = useRef(false)
  const prevCanEditRef = useRef<boolean | null>(null)

  useEffect(() => {
    controllerRef.current = controller
    connectedRef.current = connected
  }, [controller, connected])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const readFailed = listError || itemsError || freshReadFailed

  const sync = (...args: Parameters<typeof syncWithController>) => {
    void syncWithController(...args).then(() => {
      setFirstSyncDone(true)
    })
  }

  const ensureFreshAndSync = useEffectEvent(
    (target: ScratchSyncController, step: "hydrate" | "access") => {
      if (freshReadControllerRef.current === target) return
      freshReadControllerRef.current = target
      void readFreshRoadmap(refetchList, refetchItems)
        .then((fresh) => {
          if (
            !mountedRef.current ||
            !connectedRef.current ||
            controllerRef.current !== target
          ) {
            return
          }
          if (!fresh) {
            setFreshReadFailed(true)
            return
          }
          startedRef.current = true
          setFreshReadFailed(false)
          setNeedsFreshRead(false)
          sync(target, fresh.roadmap, fresh.items, step)
        })
        .finally(() => {
          if (freshReadControllerRef.current === target) {
            freshReadControllerRef.current = null
          }
        })
    },
  )

  const runInitialHydration = useEffectEvent(
    (
      target: ScratchSyncController,
      currentRoadmap: Roadmap,
      currentItems: readonly RoadmapItem[],
    ) => {
      if (!currentRoadmap.canEdit) {
        if (listFetching) return
        startedRef.current = true
        prevCanEditRef.current = false
        sync(target, currentRoadmap, currentItems, "access")
        return
      }
      if (needsFreshRead) {
        if (readFailed && !listFetching && !itemsFetching) return
        prevCanEditRef.current = currentRoadmap.canEdit
        ensureFreshAndSync(target, "hydrate")
        return
      }
      if (listFetching || itemsFetching || readFailed) return
      startedRef.current = true
      prevCanEditRef.current = currentRoadmap.canEdit
      sync(target, currentRoadmap, currentItems, "hydrate")
    },
  )

  // Mount hydration / remount version check (only against fresh reads), mid-session
  // `canEdit` flips, and re-hydration after a detach while edit access still holds.
  useEffect(() => {
    if (!controller || !connected || items === undefined) return

    if (!startedRef.current) {
      runInitialHydration(controller, roadmap, items)
      return
    }

    if (prevCanEditRef.current !== roadmap.canEdit) {
      prevCanEditRef.current = roadmap.canEdit
      if (roadmap.canEdit && needsFreshRead) {
        ensureFreshAndSync(controller, "access")
      } else {
        void controller.syncAccess(roadmap, items)
      }
      return
    }

    if (needsFreshRead && roadmap.canEdit) {
      if (readFailed && !listFetching && !itemsFetching) return
      ensureFreshAndSync(controller, "access")
      return
    }

    // Re-hydrate after an external detach (such as a Tenant Admin self-unassigning while
    // retaining `roadmaps:edit-any`) once the fresh list/items reads settle.
    if (
      phase === "idle" &&
      roadmap.canEdit &&
      !needsFreshRead &&
      !listFetching &&
      !itemsFetching &&
      !readFailed
    ) {
      void controller.hydrate(roadmap, items)
    }
  }, [
    controller,
    connected,
    roadmap,
    items,
    listFetching,
    itemsFetching,
    readFailed,
    needsFreshRead,
    phase,
  ])

  const refresh = async () => {
    setFreshReadFailed(false)
    const fresh = await readFreshRoadmap(refetchList, refetchItems)
    if (controller === null || fresh === null) {
      if (needsFreshRead) setFreshReadFailed(true)
      return
    }
    startedRef.current = true
    if (needsFreshRead) setNeedsFreshRead(false)

    setRefreshing(true)
    await syncWithController(
      controller,
      fresh.roadmap,
      fresh.items,
      "refresh",
    ).finally(() => {
      setRefreshing(false)
    })
  }

  const staleCacheAfterUnconfirmedSave =
    snapshot?.staleCacheAfterUnconfirmedSave ?? false
  const tenantSlug = useRoadmapScope()
  const keys = useRoadmapKeys()
  const queryClient = useQueryClient()
  const auth = use(AuthContext)

  const prevPhaseRef = useRef<ScratchSyncSnapshot["phase"] | null>(phase)
  const prevStaleCacheRef = useRef(staleCacheAfterUnconfirmedSave)

  useEffect(() => {
    const prevPhase = prevPhaseRef.current
    prevPhaseRef.current = phase

    if (controller === null) return

    if (
      phase === "forbidden" &&
      prevPhase !== "forbidden" &&
      // Save and Publish 403s already run `useRoadmapWriteSettlement`; skip a duplicate recheck.
      prevPhase !== "saving" &&
      roadmap.canEdit
    ) {
      void queryClient.invalidateQueries({ queryKey: keys.list() })
      void Promise.all(recheckRoadmapAccess(queryClient, auth, tenantSlug))
    } else if (phase === "not-found" && prevPhase !== "not-found") {
      void queryClient.invalidateQueries({ queryKey: keys.list() })
    }
  }, [controller, phase, roadmap.canEdit, queryClient, keys, tenantSlug, auth])

  useEffect(() => {
    const wasStale = prevStaleCacheRef.current
    prevStaleCacheRef.current = staleCacheAfterUnconfirmedSave
    if (controller === null || !staleCacheAfterUnconfirmedSave || wasStale) {
      return
    }
    void refetchList(JOIN_READ)
    void refetchItems(JOIN_READ)
  }, [controller, staleCacheAfterUnconfirmedSave, refetchList, refetchItems])

  // An earlier Save found to have landed may have changed the tenant's tags (STY-253 D6).
  const consumedUncertainSaves = snapshot?.consumedUncertainSaves ?? 0
  const prevConsumedRef = useRef(consumedUncertainSaves)
  useEffect(() => {
    const before = prevConsumedRef.current
    prevConsumedRef.current = consumedUncertainSaves
    if (consumedUncertainSaves > before) invalidateTags(queryClient, keys)
  }, [consumedUncertainSaves, queryClient, keys])

  const loadLatest = async () => {
    if (controller === null || loadingLatest) return
    setLoadingLatest(true)
    await readFreshRoadmap(refetchList, refetchItems)
      .then((fresh) =>
        fresh === null
          ? undefined
          : controller.loadLatest(fresh.roadmap, fresh.items),
      )
      .finally(() => {
        setLoadingLatest(false)
      })
  }

  const editingHold = deriveEditingHold(
    controller,
    snapshot,
    roadmap.canEdit,
    needsFreshRead,
    readFailed,
  )

  return {
    controller,
    snapshot,
    editingHold,
    opened:
      controller === null ||
      firstSyncDone ||
      (readFailed && !listFetching && !itemsFetching),
    publishHeld: holdsPublish(snapshot, editingHold.held),
    discardHeld: holdsDiscard(snapshot, editingHold.held),
    refreshing,
    loadingLatest,
    refresh,
    loadLatest,
  }
}
