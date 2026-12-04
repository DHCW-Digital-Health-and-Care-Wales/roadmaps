import { createContext, use, useSyncExternalStore } from "react"

import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"

import { RoadmapScopeContext } from "../roadmap-scope"
import type { PendingChangesRegistry } from "./pending-changes-registry"
import type {
  PendingChangesSnapshot,
  PendingChangesStore,
} from "./pending-changes-store"

/** Provided by `PendingChangesProvider`; read it through the hooks below. */
export const PendingChangesContext =
  createContext<PendingChangesRegistry | null>(null)

/** The tab's pending-edit stores, one per scope (STY-129 S3). */
export function usePendingChangesRegistry(): PendingChangesRegistry {
  const registry = use(PendingChangesContext)
  if (!registry) {
    throw new Error(
      "usePendingChangesStore must be used within a PendingChangesProvider",
    )
  }
  return registry
}

/**
 * The pending-edit store of the tab's scope (`RoadmapScopeContext`): Sheets mode's, or
 * the tenant's whose workspace this is, for changing it. Another tenant's roadmap of the
 * same id is another roadmap, with its own (STY-129 S3).
 */
export function usePendingChangesStore(): PendingChangesStore {
  return usePendingChangesRegistry().storeFor(use(RoadmapScopeContext))
}

/** Every roadmap's pending edits, publishes and notices in the scope, re-rendering on change. */
export function usePendingChanges(): PendingChangesSnapshot {
  const store = usePendingChangesStore()
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

/** One roadmap's pending edits, if it has any. */
export function useRoadmapChanges(
  roadmapId: string,
): RoadmapChanges | undefined {
  return usePendingChanges().changes.get(roadmapId)
}

/**
 * How many roadmaps of the scope have pending changes, re-rendering only when that
 * number changes: for what shows the count and nothing of the changes (STY-055).
 */
export function useChangedRoadmapCount(): number {
  const store = usePendingChangesStore()
  return useSyncExternalStore(
    store.subscribe,
    () => store.getSnapshot().changes.size,
  )
}

/**
 * How many roadmaps have pending changes in the tab, every tenant's: what signing out
 * discards (STY-129 S3). Re-renders only when that number changes.
 */
export function useChangedRoadmapCountInTab(): number {
  const registry = usePendingChangesRegistry()
  return useSyncExternalStore(registry.subscribe, registry.changedRoadmapCount)
}
