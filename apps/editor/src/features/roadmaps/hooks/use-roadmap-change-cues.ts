import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  NO_CHANGE_CUES,
  reconcileRoadmapChangeCues,
  type RoadmapChangeCues,
} from "@/domain/roadmap/roadmap-change-cues"
import { useAuth } from "@/features/auth/use-auth"

import { useUnsyncedRoadmapIds } from "../editing/use-scratch-sync"
import { useRoadmapScope } from "../roadmap-scope"

export interface ReconciledRoadmapChangeCues {
  /**
   * API-mode change cues keyed by roadmap ID, containing only roadmaps with at least
   * one cue (`byId.size` is the distinct count for `STY-219`). `undefined` in Google
   * Sheets mode, when no API session is held, or before the roadmap list has loaded
   * (`STY-189` D14, `STY-219` D6).
   */
  readonly byId: ReadonlyMap<string, RoadmapChangeCues> | undefined
  /** Looks up one roadmap's cues, returning `NO_CHANGE_CUES` when none apply or unavailable. */
  readonly of: (roadmap: Pick<Roadmap, "id">) => RoadmapChangeCues
}

const NO_CUES_LOOKUP = () => NO_CHANGE_CUES

/**
 * Reconciles the current tenant's cached roadmap list with this tab's live unsynced
 * local edit IDs (`STY-189` D9, D11–D15; reused by `STY-219` navigation). Performs zero
 * per-card reads and stays completely separate from `STY-198`'s `atRiskSource` leave
 * warnings. Keeps cues visible across refresh failure or session expiry for the same
 * person and tenant (`heldApiSessionOf`), and fails closed (`byId: undefined`) once no
 * API session is held or in Google Sheets mode.
 */
export function useRoadmapChangeCues(
  roadmaps: readonly Roadmap[] | undefined,
): ReconciledRoadmapChangeCues {
  const { mode, state } = useAuth()
  const tenantSlug = useRoadmapScope()
  const active = mode === "api" && heldApiSessionOf(state) !== null
  const unsyncedIds = useUnsyncedRoadmapIds(active ? tenantSlug : null)

  if (!active || roadmaps === undefined) {
    return { byId: undefined, of: NO_CUES_LOOKUP }
  }

  const byId = reconcileRoadmapChangeCues(roadmaps, unsyncedIds)
  return {
    byId,
    of: (roadmap) => byId.get(roadmap.id) ?? NO_CHANGE_CUES,
  }
}
