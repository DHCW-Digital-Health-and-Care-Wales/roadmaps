import { useState } from "react"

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
 * In-memory API-mode save note and "Mark as updated today" state (`2A1`, STY-187 D10;
 * reused by `STY-217`'s `2A2` atomic Save and publish): preserved across Cancel,
 * conflicts, failures and `not-listed`, and cleared on controller reset/let-go
 * (`generation`), confirmed post-Refresh unconfirmed save landing
 * (`consumedUncertainSaves`), Discard, or whenever zero private edits remain.
 */
export function useDraftSaveInputs(
  controller: ScratchSyncController | null,
  scratchSnapshot: ScratchSyncSnapshot | null,
  count: number,
  publishing: boolean,
): DraftSaveInputs {
  const draftMode = controller !== null
  const generation = scratchSnapshot?.generation ?? 0
  const consumedUncertainSaves = scratchSnapshot?.consumedUncertainSaves ?? 0

  const [note, setNote] = useState("")
  const [markUpdated, setMarkUpdated] = useState(false)
  const clear = () => {
    setNote("")
    setMarkUpdated(false)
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
    if (note !== "" || markUpdated) clear()
  }
  if (draftMode && count === 0 && !publishing && (note !== "" || markUpdated)) {
    clear()
  }

  return { note, setNote, markUpdated, setMarkUpdated, clear }
}
