import { useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { useAuth } from "@/features/auth/use-auth"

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
  type FreshRoadmapReads,
  readFreshRoadmap,
  useScratchSyncHydration,
} from "./use-scratch-sync-hydration"
import { useScratchSyncRefetches } from "./use-scratch-sync-refetches"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

export interface RoadmapScratchSync {
  readonly controller: ScratchSyncController | null
  readonly snapshot: ScratchSyncSnapshot | null
  readonly editingHold: EditingHold
  /** Single source of truth for whether scratch sync holds Publish / Save / Publish roadmap. */
  readonly publishHeld: boolean
  /** Single source of truth for whether scratch sync holds ordinary Discard. */
  readonly discardHeld: boolean
  readonly refreshing: boolean
  readonly loadingLatest: boolean
  /** Checks `GET …/scratch` after `refetchList` and `refetchItems` settle (`More → Refresh`, D12). */
  readonly refresh: () => Promise<void>
  /** Refetches roadmap + items, then runs `controller.loadLatest` (`1A3`, D3, D12). */
  readonly loadLatest: () => Promise<void>
}

export interface UseRoadmapScratchSyncOptions extends FreshRoadmapReads {
  readonly roadmap: Roadmap
  readonly listFetching: boolean
  readonly listError: boolean
  readonly items: readonly RoadmapItem[] | undefined
  readonly itemsFetching: boolean
  readonly itemsError: boolean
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
 * `staleCacheAfterUnconfirmedSave`, and coordinates `More → Refresh` and `1A3`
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

  const { needsFreshRead, readFailed, refreshing, refresh } =
    useScratchSyncHydration({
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
    })

  useScratchSyncRefetches({
    controller,
    phase,
    staleCacheAfterUnconfirmedSave:
      snapshot?.staleCacheAfterUnconfirmedSave ?? false,
    canEdit: roadmap.canEdit,
    refetchList,
    refetchItems,
  })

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
    publishHeld: holdsPublish(snapshot, editingHold.held),
    discardHeld: holdsDiscard(snapshot, editingHold.held),
    refreshing,
    loadingLatest,
    refresh,
    loadLatest,
  }
}
