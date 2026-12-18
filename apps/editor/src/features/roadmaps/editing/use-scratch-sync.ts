import { useSyncExternalStore } from "react"

import { useRoadmapScope } from "../roadmap-scope"
import { atRiskSource } from "./at-risk-source"
import { useHeldState } from "./held-state-context"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"

const NOOP_UNSUBSCRIBE = () => undefined
const NOOP_SUBSCRIBE = () => NOOP_UNSUBSCRIBE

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
  const atRisk = atRiskSource("api", useHeldState())
  return useSyncExternalStore(atRisk.subscribe, atRisk.count)
}
