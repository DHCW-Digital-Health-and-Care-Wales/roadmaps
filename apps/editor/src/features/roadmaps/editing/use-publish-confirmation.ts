import { type RefObject, use, useRef, useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type Conflict,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { useSessionAction } from "@/features/auth/session-action"
import { localToday } from "@/lib/local-today"

import { RoadmapScopeContext } from "../roadmap-scope"
import { keepMine, takeTheirs } from "./conflicts"
import { useHeldState } from "./held-state-context"
import { usePendingChangesStore } from "./pending-changes-context"
import type { SaveDraftStep } from "./save-draft-dialog"
import { useDraftSaveInputs } from "./use-draft-save-inputs"
import { usePublish } from "./use-publish"
import type { PublishSnapshotState } from "./use-publish-snapshot"
import type { RoadmapScratchSync } from "./use-roadmap-scratch-sync"
import type { UnpublishRoadmapState } from "./use-unpublish-roadmap"

function shouldCloseUnconfirmedDialog(state: {
  readonly confirming: boolean
  readonly confirmed: RoadmapChanges | null
  readonly count: number
  readonly canEdit: boolean
  readonly canPublish: boolean
  readonly scratchHoldsPublish: boolean
  readonly draftMode: boolean
  readonly draftStep: SaveDraftStep
}): boolean {
  if (!state.confirming || state.confirmed !== null) return false
  if (state.count === 0 || !state.canEdit || state.scratchHoldsPublish) {
    return true
  }
  return state.draftMode && state.draftStep === "publish" && !state.canPublish
}

function canConfirmDraftStep(
  step: SaveDraftStep,
  roadmap: Pick<Roadmap, "canEdit" | "canPublish">,
  scratchHoldsPublish: boolean,
): boolean {
  if (!roadmap.canEdit || scratchHoldsPublish) return false
  return step !== "publish" || roadmap.canPublish
}

interface UsePublishConfirmationOptions {
  readonly roadmap: Roadmap
  readonly changes: RoadmapChanges | undefined
  readonly count: number
  readonly publishing: boolean
  readonly scratchSync: RoadmapScratchSync
  readonly publishSnapshot: PublishSnapshotState
  readonly unpublishRoadmap: UnpublishRoadmapState
  readonly saveButtonRef: RefObject<HTMLButtonElement | null>
  readonly moreButtonRef: RefObject<HTMLButtonElement | null>
  readonly footFocusTarget: () => HTMLElement | null
}

/**
 * Coordinates the Save / Publish confirmation dialog (`SaveDraftDialog` in API mode,
 * `PublishDialog` in Sheets mode), API draft save inputs (`note` and `Mark as updated
 * today`), and the conflict-review reopen-save handoff (`2C3` -> `2A1`).
 */
export function usePublishConfirmation({
  roadmap,
  changes,
  count,
  publishing,
  scratchSync,
  publishSnapshot,
  unpublishRoadmap,
  saveButtonRef,
  moreButtonRef,
  footFocusTarget,
}: UsePublishConfirmationOptions) {
  const tenantSlug = use(RoadmapScopeContext)
  const { draftSession } = useHeldState()
  const store = usePendingChangesStore()
  const {
    controller,
    snapshot: scratchSnapshot,
    publishHeld: scratchHoldsPublish,
  } = scratchSync
  const draftMode = controller !== null

  const [confirming, setConfirming] = useState(false)
  // Step inside `SaveDraftDialog`: `"draft"` (`2A1`) or `"publish"` (`2A2`, STY-217).
  const [draftStep, setDraftStep] = useState<SaveDraftStep>("draft")
  const [enteredPublishFromDraft, setEnteredPublishFromDraft] = useState(false)
  // What the dialog listed when it was confirmed: set then, dropped when it is next asked.
  const [confirmed, setConfirmed] = useState<RoadmapChanges | null>(null)
  // EPC-028: Google Sheets "Mark as updated today" choice (reset on every dialog open).
  const [sheetsMarkUpdated, setSheetsMarkUpdated] = useState(false)
  // Open until closed, though deciding the last field drops the refusal it reviews.
  const [reviewing, setReviewing] = useState(false)
  // "Publish changes" / "Save to shared draft" in the review: reopens the save dialog.
  const publishAfterReviewRef = useRef(false)
  // Original trigger when `SaveDraftDialog` opens from `2B1` `▾` or `PublishSnapshotDialog`.
  const draftReturnToRef = useRef<HTMLElement | null>(null)

  const draftInputs = useDraftSaveInputs(
    controller,
    scratchSnapshot,
    count,
    publishing,
    draftMode
      ? { store: draftSession, tenantSlug, roadmapId: roadmap.id }
      : undefined,
  )
  const publish = usePublish(roadmap, {
    onSaved: draftMode ? draftInputs.clear : undefined,
  })

  // A read or background sync failure can remove the last edit, edit access, or the right
  // to publish right now (DEF-010, STY-181, STY-186): close unconfirmed dialogs so the
  // foot alert is uncovered and focusable. Confirmed dialogs stay mounted until settled.
  if (
    shouldCloseUnconfirmedDialog({
      confirming,
      confirmed,
      count,
      canEdit: roadmap.canEdit,
      canPublish: roadmap.canPublish,
      scratchHoldsPublish,
      draftMode,
      draftStep,
    })
  ) {
    setConfirming(false)
  }
  if (reviewing && !roadmap.canEdit) setReviewing(false)

  const openDraftDialog = (
    step: SaveDraftStep,
    returnTo: HTMLElement | null,
  ) => {
    draftReturnToRef.current = returnTo
    setDraftStep(step)
    setEnteredPublishFromDraft(false)
    // EPC-028: Sheets mode resets "Mark as updated today" on open; API mode keeps note & tick across Cancel (D10).
    if (!draftMode) setSheetsMarkUpdated(false)
    setConfirmed(null)
    setConfirming(true)
  }

  const ask = useSessionAction(() => {
    if (!canConfirmDraftStep("draft", roadmap, scratchHoldsPublish)) return
    openDraftDialog("draft", null)
  })

  const askSaveAndPublish = useSessionAction(() => {
    if (
      count === 0 ||
      !canConfirmDraftStep("publish", roadmap, scratchHoldsPublish)
    ) {
      return
    }
    openDraftDialog("publish", moreButtonRef.current)
  })

  const confirmDraft = (step: SaveDraftStep) => {
    if (!canConfirmDraftStep(step, roadmap, scratchHoldsPublish)) return
    publishSnapshot.dismissNotice()
    unpublishRoadmap.dismissNotice()
    setConfirmed(changes ?? NO_CHANGES)
    const today = draftInputs.markUpdated ? localToday() : undefined
    const mode = step === "publish" ? "save-and-publish" : "save-draft"
    void publish(today, draftInputs.note, mode).finally(() => {
      setConfirming(false)
    })
  }

  // EPC-028: Google Sheets-mode confirm handler (retires with `PublishDialog`).
  const confirmSheets = () => {
    if (!roadmap.canEdit) return
    setConfirmed(changes ?? NO_CHANGES)
    const today = sheetsMarkUpdated ? localToday() : undefined
    void publish(today).finally(() => {
      setConfirming(false)
    })
  }

  const decide = (resolve: typeof keepMine) => (conflict: Conflict) => {
    store.update(roadmap.id, (pending) => resolve(pending, conflict))
  }

  const onReviewClosed = () => {
    if (!publishAfterReviewRef.current) return
    publishAfterReviewRef.current = false
    ask(saveButtonRef.current)
  }

  return {
    confirming,
    draftStep,
    enteredPublishFromDraft,
    confirmed,
    // EPC-028: Google Sheets-mode dialog members (`sheetsMarkUpdated`, `setSheetsMarkUpdated`,
    // `confirmSheets`, `sheetsReturnTo`) retire alongside `PublishDialog`.
    sheetsMarkUpdated,
    setSheetsMarkUpdated,
    draftInputs,
    reviewing,
    ask,
    askSaveAndPublish,
    confirmDraft,
    confirmSheets,
    openReview: () => {
      setReviewing(true)
    },
    closeReview: () => {
      setReviewing(false)
    },
    keepMineConflict: decide(keepMine),
    takeTheirsConflict: decide(takeTheirs),
    publishAfterReview: () => {
      publishAfterReviewRef.current = true
      setReviewing(false)
    },
    onReviewClosed,
    onStepChange: (next: SaveDraftStep) => {
      setDraftStep(next)
      setEnteredPublishFromDraft(next === "publish")
    },
    cancelConfirm: () => {
      setConfirming(false)
    },
    draftReturnTo: () =>
      draftReturnToRef.current?.isConnected
        ? draftReturnToRef.current
        : (saveButtonRef.current ?? footFocusTarget()),
    sheetsReturnTo: () => saveButtonRef.current ?? footFocusTarget(),
  }
}

export type PublishConfirmation = ReturnType<typeof usePublishConfirmation>
