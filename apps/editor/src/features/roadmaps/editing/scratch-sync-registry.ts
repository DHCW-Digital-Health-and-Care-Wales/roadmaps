/**
 * The tab's scratch sync controllers, one per `(tenantSlug, roadmapId)` (STY-226 S1, S3,
 * STY-186 D14–D15): lazy per roadmap, strictly isolated across tenants, and `null` in
 * Sheets mode or outside any tenant. Detaches before local store discard on every
 * lifecycle let-go path, and coordinates same-person `expired → connected` resume across
 * tenants still held in the session.
 */

import {
  apiSessionOf,
  type AuthState,
  heldApiSessionOf,
} from "@/domain/auth/auth-client"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapScratchRepositoryFor } from "@/domain/roadmap/roadmap-scratch-repository"

import type { WriteHoldStore } from "../write-hold/write-hold-store"
import type { PendingChangesRegistry } from "./pending-changes-registry"
import {
  createScratchSyncController,
  type ScratchSyncController,
} from "./scratch-sync-controller"

export interface ScratchSyncRegistry {
  /**
   * The scratch sync controller for `(tenantSlug, roadmapId)`, created lazily and
   * reused for the life of the tab; `null` outside any tenant or in Sheets mode.
   */
  readonly controllerFor: (
    tenantSlug: string | null,
    roadmapId: string,
  ) => ScratchSyncController | null
  /** Notifies `listener` whenever any controller's snapshot changes. */
  readonly subscribe: (listener: () => void) => () => void
  /** How many roadmaps across every tenant hold unsynced or in-flight scratch work (STY-198). */
  readonly unsyncedRoadmapCount: () => number
  /**
   * Tracks auth transitions (`expired → connected`, including across intermediate
   * `connecting` states) so paused versioned scratch `PUT`/`DELETE` calls resume only
   * when the same person reconnects, and only for tenants still in their memberships
   * (STY-186 D10, S3).
   */
  readonly handleAuthState: (state: AuthState) => void
  /** Detaches and resets one roadmap's controller before local discard (e.g. `useLeadWrite`, D15). */
  readonly detachRoadmap: (tenantSlug: string, roadmapId: string) => void
  /** Detaches and resets every controller of `tenantSlug` before local discard (D15). */
  readonly detachTenant: (tenantSlug: string) => void
  /** Detaches and resets every controller in the tab before local discard (D15). */
  readonly detachAll: () => void
}

export interface ScratchSyncRegistryOptions {
  readonly pendingChanges: PendingChangesRegistry
  readonly writeHold: WriteHoldStore
  readonly scratchRepositoryFor: RoadmapScratchRepositoryFor
  /** The currently signed-in (or expired) person ID for same-person `401` resume. */
  readonly getPersonId: () => string | null
  /** Optional fresh items cache reader per `(tenantSlug, roadmapId)`. */
  readonly getItems?: (
    tenantSlug: string,
    roadmapId: string,
  ) => readonly RoadmapItem[] | undefined
  /** Called when a scratch call receives `401` (`AppError("unauthenticated")`). */
  readonly onUnauthenticated?: (() => void) | undefined
}

export function createScratchSyncRegistry({
  pendingChanges,
  writeHold,
  scratchRepositoryFor,
  getPersonId,
  getItems,
  onUnauthenticated,
}: ScratchSyncRegistryOptions): ScratchSyncRegistry {
  const byTenant = new Map<string, Map<string, ScratchSyncController>>()
  const listeners = new Set<() => void>()
  let awaitingReconnect = false
  let lastPersonId: string | null = null

  const notify = () => {
    for (const listener of [...listeners]) listener()
  }

  const detachTenant = (tenantSlug: string): void => {
    const roadmaps = byTenant.get(tenantSlug)
    if (!roadmaps) return
    for (const controller of roadmaps.values()) controller.detach()
  }

  const detachAll = (): void => {
    for (const roadmaps of byTenant.values()) {
      for (const controller of roadmaps.values()) controller.detach()
    }
  }

  return {
    controllerFor(tenantSlug, roadmapId) {
      if (tenantSlug === null) return null
      const repository = scratchRepositoryFor(tenantSlug)
      if (repository === null) return null

      let roadmaps = byTenant.get(tenantSlug)
      if (!roadmaps) {
        roadmaps = new Map()
        byTenant.set(tenantSlug, roadmaps)
      }
      let controller = roadmaps.get(roadmapId)
      if (!controller) {
        controller = createScratchSyncController({
          tenantSlug,
          roadmapId,
          store: pendingChanges.storeFor(tenantSlug),
          writeHold,
          repository,
          getPersonId,
          ...(getItems && {
            getItems: () => getItems(tenantSlug, roadmapId),
          }),
          onUnauthenticated,
        })
        roadmaps.set(roadmapId, controller)
        controller.subscribe(notify)
      }
      return controller
    },

    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    unsyncedRoadmapCount() {
      let count = 0
      for (const roadmaps of byTenant.values()) {
        for (const controller of roadmaps.values()) {
          if (controller.getSnapshot().hasUnsyncedWork) count += 1
        }
      }
      return count
    },

    handleAuthState(state) {
      const prevPersonId = lastPersonId
      const wasAwaitingReconnect = awaitingReconnect
      const nextSession = apiSessionOf(state)
      const heldSession = heldApiSessionOf(state)

      if (state.status === "expired") {
        awaitingReconnect = true
      } else if (state.status === "connected" || state.status === "ready") {
        awaitingReconnect = false
      }

      if (heldSession !== null) {
        lastPersonId = heldSession.personId
      } else if (state.status === "ready") {
        lastPersonId = null
      }

      if (nextSession === null) return

      // Fail closed on any person mismatch into connected, even across intermediate states.
      if (prevPersonId !== null && prevPersonId !== nextSession.personId) {
        detachAll()
        return
      }

      if (!wasAwaitingReconnect) return

      if (prevPersonId === null) {
        detachAll()
        return
      }

      const memberTenants = new Set(
        nextSession.memberships.map(({ tenantSlug }) => tenantSlug),
      )
      for (const [tenantSlug, roadmaps] of byTenant) {
        if (!memberTenants.has(tenantSlug)) {
          detachTenant(tenantSlug)
          continue
        }
        for (const controller of roadmaps.values()) {
          controller.resumeForPerson(nextSession.personId)
        }
      }
    },

    detachRoadmap(tenantSlug, roadmapId) {
      byTenant.get(tenantSlug)?.get(roadmapId)?.detach()
    },

    detachTenant,
    detachAll,
  }
}
