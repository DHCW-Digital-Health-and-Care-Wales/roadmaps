/**
 * The tab's pending-edit stores, one per scope (STY-129 S3): Sheets mode's one (`null`),
 * or one per API tenant, since a roadmap's id there is its slug, unique only within its
 * tenant. A store, once made, is the same one for the life of the tab, so what holds it
 * never follows a stale one; letting go of a scope's work empties its store.
 */

import {
  createPendingChangesStore,
  type PendingChangesStore,
} from "./pending-changes-store"

export interface PendingChangesRegistry {
  /** The pending edits of `tenantSlug`'s roadmaps (`null`: Sheets mode's). */
  readonly storeFor: (tenantSlug: string | null) => PendingChangesStore
  /** Tells `listener` of any change in any store, one made since included. */
  readonly subscribe: (listener: () => void) => () => void
  /** How many roadmaps have pending changes, in every store: what the tab holds. */
  readonly changedRoadmapCount: () => number
  /** Visits every `(tenantSlug, roadmapId)` pair that currently holds pending changes. */
  readonly forEachChanged: (
    visit: (tenantSlug: string | null, roadmapId: string) => void,
  ) => void
  /** Forgets every store's changes. */
  readonly discardAll: () => void
  /** Forgets every store's notices. */
  readonly clearNotices: () => void
}

/** The registry, making each scope's store with `create` the first time it is asked for. */
export function createPendingChangesRegistry(
  create: (tenantSlug: string | null) => PendingChangesStore = () =>
    createPendingChangesStore(),
): PendingChangesRegistry {
  const stores = new Map<string | null, PendingChangesStore>()
  const listeners = new Set<() => void>()
  const notify = () => {
    // Copy first, so a listener that (un)subscribes doesn't affect this round.
    for (const listener of [...listeners]) listener()
  }

  return {
    storeFor(tenantSlug) {
      let store = stores.get(tenantSlug)
      if (!store) {
        store = create(tenantSlug)
        stores.set(tenantSlug, store)
        store.subscribe(notify)
      }
      return store
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    changedRoadmapCount() {
      let count = 0
      for (const store of stores.values()) {
        count += store.getSnapshot().changes.size
      }
      return count
    },
    forEachChanged(visit) {
      for (const [tenantSlug, store] of stores) {
        for (const roadmapId of store.getSnapshot().changes.keys()) {
          visit(tenantSlug, roadmapId)
        }
      }
    },
    discardAll() {
      for (const store of stores.values()) store.discardAll()
    },
    clearNotices() {
      for (const store of stores.values()) store.clearNotices()
    },
  }
}
