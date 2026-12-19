import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  PublishSnapshotInput,
  SaveScratchMode,
} from "@/domain/roadmap/roadmap-scratch-repository"

import {
  blockedDiscardOutcome,
  blockedPublicationOutcome,
  type BlockedResult,
  type DiscardActionOutcome,
  type PublishSnapshotActionOutcome,
  type SaveActionOptions,
  type SaveActionOutcome,
  type UnpublishRoadmapActionOutcome,
} from "../scratch-sync-policy"

import { enqueue } from "./pump"
import { currentBlockedSave } from "./save"
import type { ScratchState } from "./state"

function blockedPromise<T>(blocked: BlockedResult<T>): Promise<T> {
  return blocked.kind === "resolve"
    ? Promise.resolve(blocked.outcome)
    : Promise.reject(blocked.error)
}

export function enqueueSave(
  state: ScratchState,
  mode: SaveScratchMode,
  options: SaveActionOptions = {},
): Promise<SaveActionOutcome> {
  const blocked = currentBlockedSave(state, mode, "enqueue")
  if (blocked) return blockedPromise(blocked)
  state.clearSyncFailure()
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "save",
      mode,
      options,
      resolve,
      reject,
      settled: false,
    })
  })
}

export function discard(state: ScratchState): Promise<DiscardActionOutcome> {
  if (state.phase === "forbidden") {
    return Promise.resolve(state.discardTabOnly())
  }
  const blocked = blockedDiscardOutcome(state, "enqueue")
  if (blocked) return blockedPromise(blocked)
  state.clearSyncFailure()
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "discard",
      resolve,
      reject,
      settled: false,
    })
  })
}

export function discardUnreadable(
  state: ScratchState,
): Promise<DiscardActionOutcome> {
  if (state.phase !== "unreadable") {
    return Promise.resolve({ status: "blocked" })
  }
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "discard-unreadable",
      resolve,
      reject,
      settled: false,
    })
  })
}

export function publishSnapshot(
  state: ScratchState,
  roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">,
  input: PublishSnapshotInput,
): Promise<PublishSnapshotActionOutcome> {
  state.assertOwnsRoadmap(roadmap)
  const blocked = blockedPublicationOutcome(state.phase, roadmap)
  if (blocked) return blockedPromise(blocked)
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "publish-snapshot",
      roadmap,
      input,
      resolve,
      reject,
      settled: false,
    })
  })
}

export function unpublishRoadmap(
  state: ScratchState,
  roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">,
): Promise<UnpublishRoadmapActionOutcome> {
  state.assertOwnsRoadmap(roadmap)
  const blocked = blockedPublicationOutcome(state.phase, roadmap)
  if (blocked) return blockedPromise(blocked)
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "unpublish-roadmap",
      roadmap,
      resolve,
      reject,
      settled: false,
    })
  })
}
