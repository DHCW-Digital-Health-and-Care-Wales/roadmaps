import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  markedUpdated,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type {
  ResolveTagsOutcome,
  SaveDraftInput,
  SaveScratchMode,
  SaveScratchOutcome,
  TagResolutionRequest,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError, toAppError } from "@/lib/errors"

import { countChanges } from "../pending-changes"
import {
  applyBlocked,
  blockedSaveOutcome,
  failAction,
  finishOutcome,
  type QueuedAction,
  type SaveActionOptions,
  type SaveSettlement,
} from "../scratch-sync-policy"

import { handleVersionConflict } from "./hydration"
import type { ScratchRun } from "./run"
import { reconcileUncertainSave, settleSent } from "./settlement"
import type { ScratchState, TrackedSave } from "./state"
import { writeScratch } from "./writes"

type SaveRequest = Extract<QueuedAction, { kind: "save" }>

export function currentBlockedSave(
  state: ScratchState,
  mode: SaveScratchMode,
  at: "enqueue" | "run",
) {
  return blockedSaveOutcome(
    {
      phase: state.phase,
      error: state.error,
      canEdit: Boolean(state.latestRoadmap?.canEdit),
      canPublish: Boolean(state.latestRoadmap?.canPublish),
    },
    mode,
    at,
  )
}

function acceptTags(
  state: ScratchState,
  req: SaveRequest,
  tagOutcome: ResolveTagsOutcome,
): boolean {
  const resolvedMatches =
    tagOutcome.status === "resolved" ? tagOutcome.tags : tagOutcome.resolved
  state.acceptResolvedTags(resolvedMatches)
  if (tagOutcome.status === "retired") {
    state.inFlightSave = null
    state.publish("synced")
    finishOutcome(req, {
      status: "not-listed",
      unlisted: {
        fields: [],
        tags: [...tagOutcome.retired],
        organisationIds: [],
      },
    })
    return false
  }
  return true
}

function startSave(
  state: ScratchState,
  req: SaveRequest,
  consumedEarlierSave: SaveScratchMode | null,
) {
  const roadmap = state.latestRoadmap
  if (
    !roadmap?.canEdit ||
    (req.mode === "save-and-publish" && !roadmap.canPublish)
  ) {
    finishOutcome(req, { status: "blocked" })
    return null
  }

  // Capture `sent` when Save actually runs so prior queued operations (such as
  // Discard or an in-flight PUT) have already settled against the store.
  const sent = state.storeChanges()
  const toSave = markedUpdated(sent, req.options.today)
  if (countChanges(toSave) === 0) {
    finishOutcome(
      req,
      consumedEarlierSave !== null
        ? { status: "already-saved", mode: consumedEarlierSave }
        : { status: "blocked" },
    )
    return null
  }

  const saveState: TrackedSave = { sent, undos: null }
  state.inFlightSave = saveState
  state.transition("saving")
  return { roadmap, toSave, saveState }
}

function saveFailed(
  run: ScratchRun,
  req: SaveRequest,
  saveState: TrackedSave,
  reachedSaveCall: boolean,
  caught: unknown,
): void {
  const { state, stamp } = run
  // Check generation before touching shared controller state so a late rejection
  // from an earlier generation never clears a newer Save's tracking.
  if (!run.current()) return
  state.inFlightSave = null
  const caughtError = toAppError(caught)
  // On POST …/save-and-publish, a first-send 403 never lands on the server (a
  // replayed 403 after a lost answer returns `unconfirmed` from `#postSave`) and may
  // reflect publish-only permission loss while edit access still holds (ADR-019,
  // STY-217): keep phase synced (letting the caller's read-back drive 1A4 via
  // syncAccess if canEdit also ended) and let the drain loop strip any transient
  // lastUpdated overwrite.
  if (
    reachedSaveCall &&
    req.mode === "save-and-publish" &&
    caughtError.kind === "forbidden"
  ) {
    state.publish("synced")
    failAction(req, caughtError)
    return
  }
  // Record uncertainSave before triage so a 401 on a Save replay still checks
  // GET .../scratch once the same person reconnects.
  if (reachedSaveCall && state.version !== null) {
    state.uncertainSave = {
      version: state.version,
      mode: req.mode,
      stamp,
      sent: saveState.sent,
      undos: saveState.undos,
    }
  }
  // Never auto-resume an interrupted Save or Publish across 401; only clean up any
  // unsynced scratch delta (such as a transient lastUpdated overwrite) on reconnect.
  const appError = run.triage(caught, state.hasAutoSyncWork() ? "sync" : "none")
  if (!appError) return
  if (!reachedSaveCall && (state.hasAutoSyncWork() || state.needsTagRewrite)) {
    state.enterSyncFailed("write", appError.kind)
  } else {
    state.publish("synced")
  }
  failAction(req, appError)
}

/** A tag ID swap or transient date can require a PUT even after auto-sync. */
function revisionToWrite(
  state: ScratchState,
  roadmap: Roadmap,
  toSave: RoadmapChanges,
): number | null {
  if (!state.needsPut(toSave)) return null
  const rev =
    state.baseRevision ?? state.options.repository.itemsRevision(roadmap)
  if (rev === undefined) {
    throw new AppError("unknown", {
      message: "No items revision is known for saving the scratch",
    })
  }
  return rev
}

function acceptSaveWrite(
  state: ScratchState,
  req: SaveRequest,
  outcome: Exclude<WriteScratchOutcome, { status: "version-conflict" }>,
  changes: RoadmapChanges,
  revision: number,
): boolean {
  switch (outcome.status) {
    case "written":
      state.absorbWritten(outcome, changes, revision)
      return true
    case "invalid":
      state.inFlightSave = null
      state.publish("sync-invalid")
      finishOutcome(req, { status: "invalid" })
      return false
    case "not-found":
      state.enterNotFound()
      return false
  }
}

function saveInput(
  state: ScratchState,
  options: SaveActionOptions,
  changes: RoadmapChanges,
): SaveDraftInput {
  if (state.version === null) {
    throw new AppError("unknown", {
      message: "Scratch version is missing before save",
    })
  }
  return {
    scratchVersion: state.version,
    changes,
    ...state.tags(),
    ...(options.note !== undefined ? { note: options.note } : {}),
  }
}

type Saved = Extract<SaveScratchOutcome, { status: "saved" }>

function beforeReadBack(state: ScratchState, outcome: Saved): void {
  // Clear the version before read-back: undos made while it runs must sync
  // with expectedVersion: null, never DELETE the consumed scratch (D5, D9).
  state.clearTrackedServerState()
  state.presence.reportPresence(outcome.roadmap.hasScratch, { origin: "write" })
  state.droppedOrphanCount = 0
  state.staleCacheAfterUnconfirmedSave = false
}

function finishSaved(
  state: ScratchState,
  save: TrackedSave,
  after: SaveSettlement,
): void {
  state.inFlightSave = null
  if (after.settleNow) {
    settleSent(state, save, after.items)
  } else {
    state.deferredSave = save
    state.autoSyncPausedUntilEdit = true
  }
  state.publish("synced")
}

function finishSaveOutcome(
  run: ScratchRun,
  req: SaveRequest,
  outcome: Exclude<
    SaveScratchOutcome,
    { status: "saved" | "version-conflict" }
  >,
  save: TrackedSave,
  version: string,
): void {
  const { state, stamp } = run
  state.inFlightSave = null
  switch (outcome.status) {
    case "unconfirmed":
      state.uncertainSave = { version, mode: req.mode, stamp, ...save }
      state.autoSyncPausedUntilEdit = true
      state.publish("synced")
      break
    case "unreadable":
      state.presence.reportPresence(true, { origin: "write" })
      state.enterUnreadable()
      break
    case "roadmap-not-found":
      state.enterNotFound()
      return
    default:
      state.publish("synced")
  }
  finishOutcome(req, outcome)
}

async function reconcileBeforeSave(
  req: SaveRequest,
  run: ScratchRun,
  earlierMode: SaveScratchMode,
): Promise<
  | { readonly proceed: false }
  | { readonly proceed: true; readonly consumed: SaveScratchMode | null }
> {
  const result = await reconcileUncertainSave(run)
  if (result === "stopped") {
    applyBlocked(req, currentBlockedSave(run.state, req.mode, "run"), {
      status: "blocked",
    })
    return { proceed: false }
  }
  return {
    proceed: true,
    consumed: result === "consumed" ? earlierMode : null,
  }
}

async function resolveSaveTags(
  run: ScratchRun,
  req: SaveRequest,
  tagRequests: readonly TagResolutionRequest[],
): Promise<boolean> {
  const tagOutcome = await run.state.options.repository.resolveTags(tagRequests)
  if (!run.current()) return false
  return acceptTags(run.state, req, tagOutcome)
}

async function flushScratchForSave(
  run: ScratchRun,
  req: SaveRequest,
  roadmap: Roadmap,
  toSave: RoadmapChanges,
  rev: number,
): Promise<boolean> {
  const { state } = run
  const writeOutcome = await writeScratch(state, roadmap, toSave, rev)
  if (!run.current()) return false
  if (writeOutcome.status === "version-conflict") {
    state.inFlightSave = null
    await handleVersionConflict(run)
    finishOutcome(req, { status: "version-conflict" })
    return false
  }
  return acceptSaveWrite(state, req, writeOutcome, toSave, rev)
}

async function settleSaveOutcome(
  run: ScratchRun,
  req: SaveRequest,
  saveOutcome: SaveScratchOutcome,
  saveState: TrackedSave,
  scratchVersion: string,
): Promise<void> {
  const { state } = run
  switch (saveOutcome.status) {
    case "saved": {
      beforeReadBack(state, saveOutcome)
      const after = req.options.afterSaved
        ? await req.options.afterSaved({
            public: saveOutcome.public,
            roadmap: saveOutcome.roadmap,
            replayed: saveOutcome.replayed,
          })
        : ({ settleNow: true } as const)
      if (!run.current()) return
      finishSaved(state, saveState, after)
      finishOutcome(req, saveOutcome)
      return
    }
    case "version-conflict":
      state.inFlightSave = null
      await handleVersionConflict(run)
      finishOutcome(req, saveOutcome)
      return
    default:
      finishSaveOutcome(run, req, saveOutcome, saveState, scratchVersion)
  }
}

/** Resolve active tags (D2/D9), PUT only if needed, then Save or Save and publish (D6/D16). */
export async function runSave(
  req: SaveRequest,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  const { repository } = state.options
  const blocked = currentBlockedSave(state, req.mode, "run")
  if (blocked) {
    applyBlocked(req, blocked, { status: "blocked" })
    return
  }

  let consumedEarlierSave: SaveScratchMode | null = null
  if (state.uncertainSave !== null) {
    const reconciled = await reconcileBeforeSave(
      req,
      run,
      state.uncertainSave.mode,
    )
    if (!reconciled.proceed) return
    consumedEarlierSave = reconciled.consumed
  }

  const started = startSave(state, req, consumedEarlierSave)
  if (!started) return
  const { roadmap, toSave, saveState } = started
  let reachedSaveCall = false
  try {
    // Keep the awaits together: a fully synced Save must reach POST in this turn.
    const tagRequests = state.unresolvedTags(toSave)
    if (
      tagRequests.length > 0 &&
      !(await resolveSaveTags(run, req, tagRequests))
    ) {
      return
    }

    const rev = revisionToWrite(state, roadmap, toSave)
    if (
      rev !== null &&
      !(await flushScratchForSave(run, req, roadmap, toSave, rev))
    ) {
      return
    }

    const input = saveInput(state, req.options, toSave)
    reachedSaveCall = true
    const saveOutcome =
      req.mode === "save-draft"
        ? await repository.saveDraft(roadmap, input)
        : await repository.saveAndPublish(roadmap, input)
    if (!run.current()) return

    await settleSaveOutcome(
      run,
      req,
      saveOutcome,
      saveState,
      input.scratchVersion,
    )
  } catch (caught) {
    saveFailed(run, req, saveState, reachedSaveCall, caught)
  }
}
