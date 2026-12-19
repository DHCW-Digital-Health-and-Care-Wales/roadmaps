import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { ReadScratchOutcome } from "@/domain/roadmap/roadmap-scratch-repository"
import { type AppError, toAppError } from "@/lib/errors"

import type { WriteStamp } from "../../write-hold/write-hold-store"

import type { ResumeKind, ScratchState } from "./state"

/** Bound once per pump, not once per answer: a later attachment cannot inherit a run. */
export class ScratchRun {
  readonly state: ScratchState
  readonly generation: number
  readonly stamp: WriteStamp

  constructor(state: ScratchState) {
    this.state = state
    this.generation = state.generation
    this.stamp = state.options.writeHold.stamp(state.options.tenantSlug)
  }

  current(): boolean {
    const { state, generation, stamp } = this
    if (state.generation !== generation) return false
    if (state.options.writeHold.isLetGo(stamp, state.options.tenantSlug)) {
      state.detach()
      return false
    }
    return true
  }

  /**
   * Handles generation/let-go and shared `401`/`403`/`404` errors in one place.
   * Returns `null` when handled (or already let go), else the converted `AppError`.
   */
  triage(caught: unknown, resumeOn401: ResumeKind): AppError | null {
    const { state } = this
    if (!this.current()) return null
    const appError = toAppError(caught)
    if (appError.kind === "unauthenticated") {
      state.enterUnauthenticated(resumeOn401)
      return null
    }
    if (appError.kind === "forbidden") {
      state.enterForbidden()
      return null
    }
    if (appError.kind === "not-found") {
      state.enterNotFound()
      return null
    }
    return appError
  }

  /** Superseded or let-go answers return null; request errors propagate for triage. */
  async read(
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<ReadScratchOutcome | null> {
    const { state } = this
    const abort = new AbortController()
    state.readAbort = abort
    const listRevisionAtStart = state.presence.readToken()
    try {
      const outcome = await state.options.repository.readScratch(
        roadmap,
        items,
        {
          signal: abort.signal,
        },
      )
      if (!this.current()) return null
      state.presence.reportPresenceFromStatus(
        outcome.status,
        listRevisionAtStart,
      )
      return outcome
    } finally {
      if (state.readAbort === abort) state.readAbort = null
    }
  }
}
