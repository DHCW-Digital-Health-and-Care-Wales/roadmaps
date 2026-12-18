import type { AuthMode } from "@/domain/auth/auth-client"

import type { HeldState } from "./held-state"

/**
 * External store view of the roadmaps whose edits are at risk if the tab closes or
 * disconnects/signs out: unsynced/in-flight/stranded local edits in API mode (STY-198 S1),
 * or every pending edit in Google Sheets mode.
 */
export interface AtRiskSource {
  readonly subscribe: (listener: () => void) => () => void
  readonly count: () => number
  readonly idsFor: (tenantSlug: string | null) => {
    readonly has: (roadmapId: string) => boolean
  }
}

/**
 * Selects the single source of at-risk work for `mode`: `held.scratchSync` in API mode
 * (unsynced local edits only) or `held.pendingChanges` in Google Sheets mode.
 */
export function atRiskSource(
  mode: AuthMode,
  held: Pick<HeldState, "pendingChanges" | "scratchSync">,
): AtRiskSource {
  if (mode === "api") {
    return {
      subscribe: held.scratchSync.subscribe,
      count: held.scratchSync.unsyncedRoadmapCount,
      idsFor: held.scratchSync.unsyncedRoadmapIdsFor,
    }
  }
  return {
    subscribe: held.pendingChanges.subscribe,
    count: held.pendingChanges.changedRoadmapCount,
    idsFor: (tenantSlug) =>
      held.pendingChanges.storeFor(tenantSlug).getSnapshot().changes,
  }
}
