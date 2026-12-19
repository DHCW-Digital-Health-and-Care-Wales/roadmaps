/**
 * Single-writer private server scratch sync, Save and Discard controller for one
 * `(tenantSlug, roadmapId)` pair in API mode (STY-226, STY-186 D2–D6, D8–D16).
 *
 * Lives outside React (`useSyncExternalStore` compatible) so React StrictMode double
 * renders never start duplicate `GET`/`PUT` requests or self-`409`. At most one
 * scratch/save request runs at a time per roadmap, coalescing edits while a `PUT` is
 * in flight and handing every returned `version` forward.
 */

import {
  discard,
  discardUnreadable,
  enqueueSave,
  publishSnapshot,
  unpublishRoadmap,
} from "./scratch-sync/commands"
import type {
  ScratchSyncController,
  ScratchSyncControllerOptions,
  ScratchSyncSnapshot,
} from "./scratch-sync/contract"
import {
  hydrate,
  loadLatest,
  recheckUnconfirmedSave,
  resumeForPerson,
  retry,
  settleDeferredSave,
  syncAccess,
} from "./scratch-sync/lifecycle"
import { checkPrivateEdits } from "./scratch-sync/publication"
import { ScratchState } from "./scratch-sync/state"

export type {
  ScratchSyncController,
  ScratchSyncControllerOptions,
  ScratchSyncSnapshot,
}

export function createScratchSyncController(
  options: ScratchSyncControllerOptions,
): ScratchSyncController {
  const state = new ScratchState(options)
  const hydrateOrRefresh: ScratchSyncController["refresh"] = (roadmap, items) =>
    hydrate(state, roadmap, items)
  return {
    getSnapshot: state.external.getSnapshot,
    subscribe: state.external.subscribe,
    hydrate: hydrateOrRefresh,
    refresh: hydrateOrRefresh,
    syncAccess: (roadmap, items) => syncAccess(state, roadmap, items),
    dismissDroppedOrphans() {
      state.dismissDroppedOrphans()
    },
    retry: () => retry(state),
    loadLatest: (roadmap, items) => loadLatest(state, roadmap, items),
    recheckUnconfirmedSave: (roadmap, items) =>
      recheckUnconfirmedSave(state, roadmap, items),
    settleDeferredSave(items) {
      settleDeferredSave(state, items)
    },
    resumeForPerson(personId) {
      resumeForPerson(state, personId)
    },
    discard: () => discard(state),
    discardUnreadable: () => discardUnreadable(state),
    saveDraft: (options) => enqueueSave(state, "save-draft", options),
    publishWithChanges: (options) =>
      enqueueSave(state, "save-and-publish", options),
    publishSnapshot: (roadmap, input) => publishSnapshot(state, roadmap, input),
    unpublishRoadmap: (roadmap) => unpublishRoadmap(state, roadmap),
    checkPrivateEdits: (roadmap, options) =>
      checkPrivateEdits(state, roadmap, options),
    detach() {
      state.detach()
    },
  }
}
