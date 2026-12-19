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

/** Where keyboard focus returns when coming back to the shared draft from a snapshot. */
type DraftReturnFocusTarget = "view-published-version" | "heading"

/**
 * Same-tab draft state remembered across a visit to a saved snapshot of the same
 * roadmap (`draft → snapshot → Back to shared draft`, STY-188 D11, STY-229 S8).
 * Held in memory only and discarded on sign-out, person-mismatch, or tenant removal.
 */
interface DraftReturnState {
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
  readonly takeReturnState: (
    tenantSlug: string | null,
    roadmapId: string,
  ) => DraftReturnState | null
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
 * position, and return focus target; STY-188 D11, STY-229 D1, S8). Owned by
 * `HeldState` so sign-out, person-mismatch and tenant-removal wipe it with the rest
 * of the session's held work.
 */
export function createDraftSessionStore(): DraftSessionStore {
  const saveInputs = new Map<
    string,
    EntryKey & StoredDraftSaveInputs & DraftSaveInputsStamp
  >()
  const returnStates = new Map<string, EntryKey & DraftReturnState>()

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
    takeReturnState(tenantSlug, roadmapId) {
      const key = keyOf(tenantSlug, roadmapId)
      const stored = returnStates.get(key)
      if (!stored) return null
      returnStates.delete(key)
      return { scrollY: stored.scrollY, focusTarget: stored.focusTarget }
    },
    forgetRoadmap(tenantSlug, roadmapId) {
      const key = keyOf(tenantSlug, roadmapId)
      saveInputs.delete(key)
      returnStates.delete(key)
    },
    discardTenant(tenantSlug) {
      deleteForTenant(saveInputs, tenantSlug)
      deleteForTenant(returnStates, tenantSlug)
    },
    discardAll() {
      saveInputs.clear()
      returnStates.clear()
    },
  }
}
