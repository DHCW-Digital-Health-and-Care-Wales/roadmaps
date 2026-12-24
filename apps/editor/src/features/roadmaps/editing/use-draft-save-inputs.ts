import { useEffect, useState } from "react"

import type { DraftSessionStore } from "./draft-session-store"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"

export interface DraftSaveInputs {
  readonly note: string
  readonly setNote: (value: string) => void
  readonly markUpdated: boolean
  readonly setMarkUpdated: (checked: boolean) => void
  readonly clear: () => void
}

/**
 * Optional tab-scoped persistence so save note and `Mark as updated today` survive
 * visiting a saved snapshot of the same roadmap (`draft → snapshot → draft`,
 * STY-188 D11, STY-229 S8).
 */
export interface DraftSaveInputsSession {
  readonly store: DraftSessionStore
  readonly tenantSlug: string | null
  readonly roadmapId: string
}

const EMPTY_INPUTS = { note: "", markUpdated: false } as const

/**
 * In-memory API-mode save note and "Mark as updated today" state (`2A1`, STY-187 D10;
 * reused by `STY-217`'s `2A2` atomic Save and publish and persisted across same-roadmap
 * snapshot visits by `STY-229` S8): preserved across Cancel, conflicts, failures,
 * `not-listed`, `tag-limit-reached`, and same-roadmap snapshot visits, and cleared on
 * controller reset/let-go (`generation`), confirmed post-Refresh unconfirmed save landing
 * (`consumedUncertainSaves`), Discard, or whenever zero private edits remain.
 */
export function useDraftSaveInputs(
  controller: ScratchSyncController | null,
  scratchSnapshot: ScratchSyncSnapshot | null,
  count: number,
  publishing: boolean,
  session?: DraftSaveInputsSession,
): DraftSaveInputs {
  const draftMode = controller !== null
  const generation = scratchSnapshot?.generation ?? 0
  const consumedUncertainSaves = scratchSnapshot?.consumedUncertainSaves ?? 0
  const sessionStore = session?.store
  const sessionTenant = session?.tenantSlug ?? null
  const sessionRoadmapId = session?.roadmapId

  const [inputs, setInputs] = useState<{
    readonly note: string
    readonly markUpdated: boolean
  }>(() => {
    if (
      !controller ||
      !sessionStore ||
      sessionRoadmapId === undefined ||
      (count === 0 && !publishing)
    ) {
      return EMPTY_INPUTS
    }
    return (
      sessionStore.readSaveInputs(sessionTenant, sessionRoadmapId, {
        controller,
        generation,
        consumedUncertainSaves,
      }) ?? EMPTY_INPUTS
    )
  })
  const { note, markUpdated } = inputs

  const setNote = (value: string) => {
    setInputs((prev) => ({ ...prev, note: value }))
  }
  const setMarkUpdated = (checked: boolean) => {
    setInputs((prev) => ({ ...prev, markUpdated: checked }))
  }
  const clear = () => {
    setInputs(EMPTY_INPUTS)
    if (sessionStore && sessionRoadmapId !== undefined) {
      sessionStore.clearSaveInputs(sessionTenant, sessionRoadmapId)
    }
  }

  const [seenReset, setSeenReset] = useState({
    controller,
    generation,
    consumedUncertainSaves,
  })
  if (
    seenReset.controller !== controller ||
    seenReset.generation !== generation ||
    seenReset.consumedUncertainSaves !== consumedUncertainSaves
  ) {
    setSeenReset({ controller, generation, consumedUncertainSaves })
    if (note !== "" || markUpdated) setInputs(EMPTY_INPUTS)
  }
  if (draftMode && count === 0 && !publishing && (note !== "" || markUpdated)) {
    setInputs(EMPTY_INPUTS)
  }

  useEffect(() => {
    if (!sessionStore || sessionRoadmapId === undefined) return
    if (!controller || (count === 0 && !publishing)) {
      sessionStore.clearSaveInputs(sessionTenant, sessionRoadmapId)
      return
    }
    sessionStore.writeSaveInputs(sessionTenant, sessionRoadmapId, {
      note,
      markUpdated,
      controller,
      generation,
      consumedUncertainSaves,
    })
  }, [
    sessionStore,
    sessionTenant,
    sessionRoadmapId,
    controller,
    count,
    publishing,
    note,
    markUpdated,
    generation,
    consumedUncertainSaves,
  ])

  return { note, setNote, markUpdated, setMarkUpdated, clear }
}
