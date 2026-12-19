import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { recordUserSaveUndos } from "../pending-changes"
import type { PendingUpdateSource } from "../pending-changes-store"
import type { DiscardActionOutcome } from "../scratch-sync-policy"

import { enqueue, schedulePump } from "./pump"
import { settleSent } from "./settlement"
import type { ScratchState } from "./state"

function onStoreUpdate(
  state: ScratchState,
  next: RoadmapChanges | undefined,
  previous: RoadmapChanges | undefined,
  source: PendingUpdateSource,
): void {
  if (state.internalStoreMutation || !state.attached) return
  if (source === "user") {
    for (const save of [state.inFlightSave, state.uncertainSave]) {
      if (!save) continue
      save.undos = recordUserSaveUndos(
        save.undos,
        previous ?? NO_CHANGES,
        next ?? NO_CHANGES,
        save.sent,
      )
    }
    // Never replay a failed confirmed Discard over edits made after the failure.
    if (state.phase === "sync-failed" && state.failedOperation === "discard") {
      state.failedOperation = "write"
    }
    state.autoSyncPausedUntilEdit = false
  }
  if (state.phase === "sync-invalid") {
    state.transition("synced")
  } else {
    state.publish()
  }
  if (state.canAutoSync() && state.hasAutoSyncWork()) schedulePump(state)
}

function attach(
  state: ScratchState,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): void {
  state.attached = true
  state.latestRoadmap = roadmap
  state.latestItems = items
  if (state.unsubscribeStore) return
  state.unsubscribeStore = state.options.store.subscribeChanges(
    state.options.roadmapId,
    {
      onUpdate(next, previous, source) {
        onStoreUpdate(state, next, previous, source)
      },
      onDiscard() {
        if (state.internalStoreMutation || !state.attached) return
        // External discard must detach synchronously, without a scratch DELETE (D15).
        state.detach()
      },
    },
  )
}

function enqueueHydrate(
  state: ScratchState,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): Promise<void> {
  if (state.phase === "unauthenticated") return Promise.resolve()
  attach(state, roadmap, items)
  const queued = state.queue.hydration()
  if (queued) {
    return new Promise((resolve) => {
      queued.resolvers.push(resolve)
    })
  }
  return new Promise((resolve) => {
    enqueue(state, {
      kind: "hydrate",
      roadmap,
      items,
      resolvers: [resolve],
      settled: false,
    })
  })
}

function enqueueRefresh(
  state: ScratchState,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): Promise<void> {
  if (state.phase === "unauthenticated") return Promise.resolve()
  attach(state, roadmap, items)
  return new Promise((resolve) => {
    enqueue(state, {
      kind: "refresh",
      roadmap,
      items,
      resolve,
      settled: false,
    })
  })
}

export function hydrate(
  state: ScratchState,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): Promise<void> {
  state.assertOwnsRoadmap(roadmap)
  state.latestRoadmap = roadmap
  state.latestItems = items
  if (!roadmap.canEdit) {
    state.handleAccessLost()
    return Promise.resolve()
  }
  // Hydrate once per tab on first mount; remounts and More -> Refresh compare versions (D14).
  if (!state.hydrated) {
    return enqueueHydrate(state, roadmap, items)
  }
  return enqueueRefresh(state, roadmap, items)
}

export function syncAccess(
  state: ScratchState,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): Promise<void> {
  state.assertOwnsRoadmap(roadmap)
  state.latestRoadmap = roadmap
  if (!roadmap.canEdit) {
    state.handleAccessLost()
    return Promise.resolve()
  }
  state.latestItems = items
  if (state.phase === "forbidden") {
    state.hydrated = false
    state.transition("idle")
  }
  if (!state.hydrated) {
    return enqueueHydrate(state, roadmap, items)
  }
  return Promise.resolve()
}

export function retry(
  state: ScratchState,
  discard: () => Promise<DiscardActionOutcome>,
): Promise<void> {
  const roadmap = state.latestRoadmap
  if (!roadmap?.canEdit) return Promise.resolve()
  if (state.phase === "load-failed") {
    return enqueueHydrate(state, roadmap, state.latestItems)
  }
  if (state.phase === "sync-failed") {
    const retryDiscard = state.failedOperation === "discard"
    state.failedOperation = null
    state.transition("synced")
    if (retryDiscard) {
      // Callers read the updated snapshot phase/error; suppress rejection from retry().
      return discard().then(
        () => undefined,
        () => undefined,
      )
    }
    if (state.hasAutoSyncWork()) schedulePump(state)
  }
  return Promise.resolve()
}

export function loadLatest(
  state: ScratchState,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): Promise<void> {
  state.assertOwnsRoadmap(roadmap)
  if (state.phase !== "stale-conflict") return Promise.resolve()
  state.latestRoadmap = roadmap
  state.latestItems = items
  if (!roadmap.canEdit) {
    state.handleAccessLost()
    return Promise.resolve()
  }
  attach(state, roadmap, items)
  return new Promise((resolve) => {
    enqueue(state, {
      kind: "load-latest",
      roadmap,
      items,
      resolve,
      settled: false,
    })
  })
}

export function recheckUnconfirmedSave(
  state: ScratchState,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): Promise<void> {
  state.assertOwnsRoadmap(roadmap)
  if (!state.attached || state.uncertainSave === null) return Promise.resolve()
  if (
    state.options.writeHold.isLetGo(
      state.uncertainSave.stamp,
      state.options.tenantSlug,
    )
  ) {
    state.detach()
    return Promise.resolve()
  }
  if (!roadmap.canEdit) {
    state.handleAccessLost()
    return Promise.resolve()
  }
  return enqueueRefresh(state, roadmap, items)
}

export function settleDeferredSave(
  state: ScratchState,
  items?: readonly RoadmapItem[],
): void {
  if (!state.attached || state.deferredSave === null) return
  const deferred = state.deferredSave
  state.deferredSave = null
  state.autoSyncPausedUntilEdit = false
  settleSent(state, deferred, items)
  state.publish()
  if (state.canAutoSync() && state.hasAutoSyncWork()) schedulePump(state)
}

export function resumeForPerson(
  state: ScratchState,
  personId: string | null,
): void {
  if (state.phase !== "unauthenticated") return
  // Fail closed if another person (or no person) signed in (D10, ADR-018).
  if (
    state.expiredPersonId === null ||
    personId === null ||
    personId !== state.expiredPersonId
  ) {
    state.detach()
    return
  }
  const kind = state.resumeKind
  state.resumeKind = "none"
  state.expiredPersonId = null

  switch (kind) {
    case "none":
      state.publish("synced")
      return
    case "none-unreadable":
      state.publish("unreadable")
      return
    case "hydrate":
      state.publish("idle")
      if (state.latestRoadmap?.canEdit) {
        void enqueueHydrate(state, state.latestRoadmap, state.latestItems)
      }
      return
    case "conflict-check":
      state.queue.pendingConflictCheck = true
      state.publish("stale-conflict")
      schedulePump(state)
      return
    case "sync":
      state.publish("synced")
      if (state.canAutoSync() && state.hasAutoSyncWork()) schedulePump(state)
      return
  }
}
