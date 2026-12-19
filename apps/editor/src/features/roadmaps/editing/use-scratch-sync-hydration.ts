import { useEffect, useRef, useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import {
  type FreshRoadmapReads,
  nextLifecycleSync,
  readFreshRoadmap,
  syncWithController,
} from "./roadmap-scratch-sync-lifecycle"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"

interface UseScratchSyncHydrationOptions extends FreshRoadmapReads {
  readonly controller: ScratchSyncController | null
  readonly phase: ScratchSyncSnapshot["phase"] | undefined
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

async function runFreshReadSync({
  controller,
  step,
  refetchList,
  refetchItems,
  isCurrent,
  onFailed,
  onReady,
  onSettled,
}: FreshRoadmapReads & {
  readonly controller: ScratchSyncController
  readonly step: "hydrate" | "access"
  readonly isCurrent: () => boolean
  readonly onFailed: () => void
  readonly onReady: () => void
  readonly onSettled: () => void
}): Promise<void> {
  try {
    const fresh = await readFreshRoadmap(refetchList, refetchItems)
    if (!isCurrent()) return
    if (!fresh) {
      onFailed()
      return
    }
    onReady()
    void syncWithController(controller, fresh.roadmap, fresh.items, step)
  } finally {
    onSettled()
  }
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

  useEffect(() => {
    if (!controller || !connected || items === undefined) return

    const decision = nextLifecycleSync({
      started: startedRef.current,
      prevCanEdit: prevCanEditRef.current,
      canEdit: roadmap.canEdit,
      needsFreshRead,
      listFetching,
      itemsFetching,
      readFailed,
      phase,
    })
    if (decision.kind === "none") return

    if (decision.nextPrevCanEdit !== undefined) {
      prevCanEditRef.current = decision.nextPrevCanEdit
    }
    if (decision.kind === "direct") {
      if (decision.markStarted) startedRef.current = true
      void syncWithController(controller, roadmap, items, decision.step)
      return
    }

    if (freshReadControllerRef.current === controller) return
    freshReadControllerRef.current = controller
    void runFreshReadSync({
      controller,
      step: decision.step,
      refetchList,
      refetchItems,
      isCurrent: () =>
        mountedRef.current &&
        connectedRef.current &&
        controllerRef.current === controller,
      onFailed: () => {
        setFreshReadFailed(true)
      },
      onReady: () => {
        startedRef.current = true
        setFreshReadFailed(false)
        setNeedsFreshRead(false)
      },
      onSettled: () => {
        if (freshReadControllerRef.current === controller) {
          freshReadControllerRef.current = null
        }
      },
    })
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
    refetchList,
    refetchItems,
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
