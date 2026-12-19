import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { CheckPrivateEditsOutcome } from "@/domain/roadmap/roadmap-scratch-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { toAppError } from "@/lib/errors"

import {
  applyBlocked,
  blockedPublicationOutcome,
  failAction,
  finishOutcome,
  type QueuedAction,
} from "../scratch-sync-policy"

import type { ScratchRun } from "./run"
import { AUTO_SYNC_ALLOWED_PHASES, type ScratchState } from "./state"

export function checkPrivateEdits(
  state: ScratchState,
  roadmap: Pick<Roadmap, "id" | "itemsLocation">,
  options?: RepositoryReadOptions,
): Promise<CheckPrivateEditsOutcome> {
  state.assertOwnsRoadmap(roadmap)
  const runGen = state.generation
  const startSeq = state.presence.sequence
  const listRevisionAtStart = state.presence.readToken()
  const stamp = state.options.writeHold.stamp(state.options.tenantSlug)
  return state.options.repository
    .checkPrivateEdits(roadmap, options)
    .then((outcome) => {
      // Ignore stale answers when a newer write started or confirmed while this
      // read was in flight, or after detach / let-go (STY-189 D11–D13).
      if (
        runGen === state.generation &&
        !state.options.writeHold.isLetGo(stamp, state.options.tenantSlug) &&
        !state.queue.busy &&
        state.presence.sequence === startSeq
      ) {
        state.presence.reportPresenceFromStatus(
          outcome.status,
          listRevisionAtStart,
        )
      }
      return outcome
    })
    .catch((caught: unknown) => {
      if (
        runGen === state.generation &&
        toAppError(caught).kind === "unauthenticated"
      ) {
        state.options.onUnauthenticated?.()
      }
      throw caught
    })
}

type PublicationRequest = Extract<
  QueuedAction,
  { kind: "publish-snapshot" | "unpublish-roadmap" }
>

function publicationWriteFailed(
  run: ScratchRun,
  req: PublicationRequest,
  caught: unknown,
): void {
  if (!run.current()) return
  const { state } = run
  const appError = toAppError(caught)
  if (appError.kind === "unauthenticated") {
    if (state.attached && AUTO_SYNC_ALLOWED_PHASES.has(state.phase)) {
      state.enterUnauthenticated(state.hasAutoSyncWork() ? "sync" : "none")
      return
    }
    // Preserve unattached `idle` and scratch recovery/terminal phases across a
    // publish/unpublish 401 so reconnecting never drops active recovery holds or errors.
    failAction(req, appError)
    state.queue.rejectPublications(appError)
    state.options.onUnauthenticated?.()
    return
  }
  if (appError.kind === "not-found") {
    finishOutcome<{ status: "roadmap-not-found" }>(req, {
      status: "roadmap-not-found",
    })
    return
  }
  // Leave scratch sync phase, version and edits untouched on 403 or transport errors
  // (STY-218 D7: losing publish permission does not imply losing scratch edit access).
  failAction(req, appError)
}

/** A publication shares the FIFO, never the private scratch preconditions. */
export async function runPublicationWrite(
  req: PublicationRequest,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  const blocked = blockedPublicationOutcome(state.phase, req.roadmap)
  if (blocked) {
    applyBlocked<{ status: "blocked" }>(req, blocked, { status: "blocked" })
    return
  }
  try {
    const { repository } = state.options
    if (req.kind === "publish-snapshot") {
      const outcome = await repository.publishSnapshot(req.roadmap, req.input)
      if (run.current()) finishOutcome(req, outcome)
    } else {
      const outcome = await repository.unpublishRoadmap(req.roadmap)
      if (run.current()) finishOutcome(req, outcome)
    }
  } catch (caught) {
    publicationWriteFailed(run, req, caught)
  }
}
