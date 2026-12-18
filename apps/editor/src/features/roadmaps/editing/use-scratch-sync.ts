import { useSyncExternalStore } from "react"

import type { AuthMode } from "@/domain/auth/auth-client"

import { useRoadmapScope } from "../roadmap-scope"
import type { HeldState } from "./held-state"
import { useHeldState } from "./held-state-context"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"

const NOOP_UNSUBSCRIBE = () => undefined
const NOOP_SUBSCRIBE = () => NOOP_UNSUBSCRIBE

/**
 * Single source of truth for roadmaps whose edits are at risk if the tab closes or
 * disconnects/signs out: unsynced/in-flight/stranded local edits in API mode (STY-198 S1),
 * or every pending edit in Google Sheets mode.
 */
export function atRiskSource(
  mode: AuthMode,
  held: Pick<HeldState, "pendingChanges" | "scratchSync">,
): {
  readonly subscribe: (listener: () => void) => () => void
  readonly count: () => number
  readonly idsFor: (tenantSlug: string | null) => {
    readonly has: (roadmapId: string) => boolean
  }
} {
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

/**
 * The API-mode private scratch sync controller for `(tenantSlug, roadmapId)`, or `null`
 * in Google Sheets mode and outside any tenant scope (STY-186 D14).
 */
export function useScratchSyncController(
  roadmapId: string,
): ScratchSyncController | null {
  const tenantSlug = useRoadmapScope()
  const { scratchSync } = useHeldState()
  return scratchSync.controllerFor(tenantSlug, roadmapId)
}

/**
 * Subscribes to `controller`'s external snapshot via `useSyncExternalStore`, or returns
 * `null` when `controller` is `null` (Sheets mode).
 */
export function useScratchSyncSnapshot(
  controller: ScratchSyncController | null,
): ScratchSyncSnapshot | null {
  return useSyncExternalStore(
    controller ? controller.subscribe : NOOP_SUBSCRIBE,
    () => (controller ? controller.getSnapshot() : null),
  )
}

/**
 * How many roadmaps across every API tenant currently hold unsynced or in-flight local
 * edits in this tab (STY-198 S1). Re-renders only when that count changes.
 */
export function useUnsyncedRoadmapCountInTab(): number {
  const { scratchSync } = useHeldState()
  return useSyncExternalStore(
    scratchSync.subscribe,
    scratchSync.unsyncedRoadmapCount,
  )
}
