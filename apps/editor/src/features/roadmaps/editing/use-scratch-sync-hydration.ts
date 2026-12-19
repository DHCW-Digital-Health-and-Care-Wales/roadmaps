import type { RefetchOptions } from "@tanstack/react-query"
import { useEffect, useEffectEvent, useRef, useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { JOIN_READ } from "../hooks/roadmap-queries"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"

interface RefetchResult<T> {
  readonly isError: boolean
  readonly data?: T | undefined
}

export interface FreshRoadmapReads {
  readonly refetchList: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<Roadmap | null>>
  readonly refetchItems: (
    options?: RefetchOptions,
  ) => Promise<RefetchResult<RoadmapItem[]>>
}

interface UseScratchSyncHydrationOptions extends FreshRoadmapReads {
  readonly controller: ScratchSyncController | null
  readonly phase: ScratchSyncSnapshot["phase"] | null
  readonly connected: boolean
  readonly roadmap: Roadmap
  readonly items: readonly RoadmapItem[] | undefined
  readonly listFetching: boolean
  readonly listError: boolean
  readonly itemsFetching: boolean
  readonly itemsError: boolean
}

interface ScratchSyncHydration {
  readonly needsFreshRead: boolean
  readonly readFailed: boolean
  readonly refreshing: boolean
  readonly refresh: () => Promise<void>
}

export async function readFreshRoadmap(
  refetchList: FreshRoadmapReads["refetchList"],
  refetchItems: FreshRoadmapReads["refetchItems"],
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

/**
 * Coordinates mount hydration, cached-remount fresh-read gating (`S1`, `D8`),
 * mid-session `canEdit` flips, post-detach re-hydration, and `More → Refresh` (`D12`)
 * for one roadmap view's `ScratchSyncController`.
 */
export function useScratchSyncHydration({
  controller,
  phase,
  connected,
  roadmap,
  items,
  listFetching,
  listError,
  itemsFetching,
  itemsError,
  refetchList,
  refetchItems,
}: UseScratchSyncHydrationOptions): ScratchSyncHydration {
  const [refreshing, setRefreshing] = useState(false)
  // Remember whether items were already cached when this view mounted: if so, await one
  // fresh roadmap + items read before hydrating/reconciling so edits to newly saved items
  // are never misclassified as orphans against stale cache (S1, D8).
  const [needsFreshRead, setNeedsFreshRead] = useState(
    () => items !== undefined,
  )
  const [freshReadFailed, setFreshReadFailed] = useState(false)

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
          void syncWithController(target, fresh.roadmap, fresh.items, step)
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
        void target.syncAccess(currentRoadmap, currentItems)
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
      void syncWithController(target, currentRoadmap, currentItems, "hydrate")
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

  return { needsFreshRead, readFailed, refreshing, refresh }
}
