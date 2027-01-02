import type { SnapshotHistoryFilter } from "@/domain/roadmap/roadmap-snapshot"

import type { ScratchSyncController } from "./scratch-sync-controller"

/** Stamp binding persisted draft save inputs to one controller lifecycle. */
interface DraftSaveInputsStamp {
  readonly controller: ScratchSyncController
  readonly generation: number
  readonly consumedUncertainSaves: number
}

interface StoredDraftSaveInputs {
  readonly note: string
  readonly markUpdated: boolean
}

/**
 * Where keyboard focus returns when coming back to the shared draft from a snapshot, by its
 * `id` where that is an item's **…** or what opens the product details (STY-316).
 */
export type DraftReturnFocusTarget =
  | "view-published-version"
  | "review"
  | "snapshots"
  | "save"
  | "heading"
  | { readonly id: string }

/**
 * Same-tab draft state remembered across a visit to a saved snapshot of the same
 * roadmap (`draft → snapshot → Back to shared draft`, STY-188 D11, STY-229 S8).
 * Held in memory only and discarded on sign-out, person-mismatch, or tenant removal.
 */
interface DraftReturnState {
  /**
   * The visit to an item's address it left, if it was one and going back is a return to it:
   * any other visit is none (STY-315, STY-319).
   */
  readonly itemVisit?: string | undefined
  readonly scrollY: number
  readonly focusTarget: DraftReturnFocusTarget
}

export interface DraftSessionStore {
  readonly readSaveInputs: (
    tenantSlug: string | null,
    roadmapId: string,
    stamp: DraftSaveInputsStamp,
  ) => StoredDraftSaveInputs | null
  readonly writeSaveInputs: (
    tenantSlug: string | null,
    roadmapId: string,
    entry: StoredDraftSaveInputs & DraftSaveInputsStamp,
  ) => void
  readonly clearSaveInputs: (
    tenantSlug: string | null,
    roadmapId: string,
  ) => void
  readonly saveReturnState: (
    tenantSlug: string | null,
    roadmapId: string,
    state: DraftReturnState,
  ) => void
  readonly peekReturnState: (
    tenantSlug: string | null,
    roadmapId: string,
  ) => DraftReturnState | null
  readonly takeReturnState: (
    tenantSlug: string | null,
    roadmapId: string,
  ) => DraftReturnState | null
  /** Active history panel filter for this roadmap (`"all"` by default; STY-188 D13). */
  readonly readHistoryFilter: (
    tenantSlug: string | null,
    roadmapId: string,
  ) => SnapshotHistoryFilter
  readonly writeHistoryFilter: (
    tenantSlug: string | null,
    roadmapId: string,
    filter: SnapshotHistoryFilter,
  ) => void
  /** Remembered reading position in the history panel body for this roadmap and filter (`STY-188` S8). */
  readonly readHistoryScrollTop: (
    tenantSlug: string | null,
    roadmapId: string,
    filter: SnapshotHistoryFilter,
  ) => number | null
  readonly writeHistoryScrollTop: (
    tenantSlug: string | null,
    roadmapId: string,
    filter: SnapshotHistoryFilter,
    scrollTop: number,
  ) => void
  readonly forgetRoadmap: (tenantSlug: string | null, roadmapId: string) => void
  readonly discardTenant: (tenantSlug: string) => void
  readonly discardAll: () => void
}

interface EntryKey {
  readonly tenantSlug: string | null
  readonly roadmapId: string
}

function keyOf(tenantSlug: string | null, roadmapId: string): string {
  return `${tenantSlug ?? ""}\0${roadmapId}`
}

function scrollKeyOf(
  tenantSlug: string | null,
  roadmapId: string,
  filter: SnapshotHistoryFilter,
): string {
  return `${keyOf(tenantSlug, roadmapId)}\0${filter}`
}

function deleteForTenant<T extends EntryKey>(
  map: Map<string, T>,
  tenantSlug: string,
): void {
  for (const [key, entry] of map) {
    if (entry.tenantSlug === tenantSlug) {
      map.delete(key)
    }
  }
}

/**
 * Per-tab, in-memory store for API-mode draft UI state that survives visiting a
 * snapshot of the same roadmap (save note, `Mark as updated today` tick, scroll
 * position, return focus target, history panel filter and reading position; STY-188
 * D11, D13, S8, STY-229 D1, S8). Owned by `HeldState` so sign-out, person-mismatch
 * and tenant-removal wipe it with the rest of the session's held work.
 */
export function createDraftSessionStore(): DraftSessionStore {
  const saveInputs = new Map<
    string,
    EntryKey & StoredDraftSaveInputs & DraftSaveInputsStamp
  >()
  const returnStates = new Map<string, EntryKey & DraftReturnState>()
  const historyFilters = new Map<
    string,
    EntryKey & { readonly filter: SnapshotHistoryFilter }
  >()
  const historyScrollTops = new Map<
    string,
    EntryKey & { readonly scrollTop: number }
  >()

  const peekReturnState: DraftSessionStore["peekReturnState"] = (
    tenantSlug,
    roadmapId,
  ) => {
    const stored = returnStates.get(keyOf(tenantSlug, roadmapId))
    if (!stored) return null
    const { itemVisit, scrollY, focusTarget } = stored
    return { itemVisit, scrollY, focusTarget }
  }

  return {
    readSaveInputs(tenantSlug, roadmapId, stamp) {
      const key = keyOf(tenantSlug, roadmapId)
      const stored = saveInputs.get(key)
      if (!stored) return null
      if (
        stored.controller !== stamp.controller ||
        stored.generation !== stamp.generation ||
        stored.consumedUncertainSaves !== stamp.consumedUncertainSaves
      ) {
        saveInputs.delete(key)
        return null
      }
      return { note: stored.note, markUpdated: stored.markUpdated }
    },
    writeSaveInputs(tenantSlug, roadmapId, entry) {
      const key = keyOf(tenantSlug, roadmapId)
      if (entry.note === "" && !entry.markUpdated) {
        saveInputs.delete(key)
        return
      }
      saveInputs.set(key, { tenantSlug, roadmapId, ...entry })
    },
    clearSaveInputs(tenantSlug, roadmapId) {
      saveInputs.delete(keyOf(tenantSlug, roadmapId))
    },
    saveReturnState(tenantSlug, roadmapId, state) {
      returnStates.set(keyOf(tenantSlug, roadmapId), {
        tenantSlug,
        roadmapId,
        ...state,
      })
    },
    peekReturnState,
    takeReturnState(tenantSlug, roadmapId) {
      const stored = peekReturnState(tenantSlug, roadmapId)
      returnStates.delete(keyOf(tenantSlug, roadmapId))
      return stored
    },
    readHistoryFilter(tenantSlug, roadmapId) {
      return historyFilters.get(keyOf(tenantSlug, roadmapId))?.filter ?? "all"
    },
    writeHistoryFilter(tenantSlug, roadmapId, filter) {
      const key = keyOf(tenantSlug, roadmapId)
      if (filter === "all") {
        historyFilters.delete(key)
        return
      }
      historyFilters.set(key, { tenantSlug, roadmapId, filter })
    },
    readHistoryScrollTop(tenantSlug, roadmapId, filter) {
      return (
        historyScrollTops.get(scrollKeyOf(tenantSlug, roadmapId, filter))
          ?.scrollTop ?? null
      )
    },
    writeHistoryScrollTop(tenantSlug, roadmapId, filter, scrollTop) {
      historyScrollTops.set(scrollKeyOf(tenantSlug, roadmapId, filter), {
        tenantSlug,
        roadmapId,
        scrollTop,
      })
    },
    forgetRoadmap(tenantSlug, roadmapId) {
      const key = keyOf(tenantSlug, roadmapId)
      saveInputs.delete(key)
      returnStates.delete(key)
      historyFilters.delete(key)
      historyScrollTops.delete(scrollKeyOf(tenantSlug, roadmapId, "all"))
      historyScrollTops.delete(scrollKeyOf(tenantSlug, roadmapId, "published"))
    },
    discardTenant(tenantSlug) {
      deleteForTenant(saveInputs, tenantSlug)
      deleteForTenant(returnStates, tenantSlug)
      deleteForTenant(historyFilters, tenantSlug)
      deleteForTenant(historyScrollTops, tenantSlug)
    },
    discardAll() {
      saveInputs.clear()
      returnStates.clear()
      historyFilters.clear()
      historyScrollTops.clear()
    },
  }
}
