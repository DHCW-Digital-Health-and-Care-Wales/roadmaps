import { type RefObject, use, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { PinnedFoot } from "@/components/layout/pinned-foot"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { publicationState, type Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import {
  type Conflict,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { useSessionAction } from "@/features/auth/session-action"
import { localToday } from "@/lib/local-today"

import { RoadmapScopeContext } from "../roadmap-scope"
import { ConflictReviewDialog } from "./conflict-review-dialog"
import { keepMine, openConflicts, takeTheirs } from "./conflicts"
import { DiscardDialog, type DiscardDialogVariant } from "./discard-dialog"
import { useHeldState } from "./held-state-context"
import type { PageItem } from "./page-items"
import { PendingBar } from "./pending-bar"
import { countChanges, publishesNoItems } from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import {
  discardable,
  editAction,
  pinnedDraftPublish,
  publishAction,
} from "./pending-changes-store"
import { PrivateEditsBar } from "./private-edits-bar"
import { PublishDialog } from "./publish-dialog"
import { PublishOutcomeNotice } from "./publish-outcome-notice"
import { PublishSnapshotDialog } from "./publish-snapshot-dialog"
import { PublishSnapshotNotice } from "./publish-snapshot-notice"
import { PublishedStateDialog } from "./published-state-dialog"
import { PublishedStateNotice } from "./published-state-notice"
import { RefusalNotice } from "./refusal-notice"
import { SaveDraftDialog, type SaveDraftStep } from "./save-draft-dialog"
import { ScratchSyncNotice } from "./scratch-sync-notice"
import { roadmapFootTone, type ScratchSyncPhase } from "./scratch-sync-policy"
import { UnpublishRoadmapDialog } from "./unpublish-roadmap-dialog"
import { UnpublishRoadmapNotice } from "./unpublish-roadmap-notice"
import { useDraftSaveInputs } from "./use-draft-save-inputs"
import { usePublish } from "./use-publish"
import type { PublishSnapshotState } from "./use-publish-snapshot"
import type { PublishedState } from "./use-published-state"
import type { RoadmapScratchSync } from "./use-roadmap-scratch-sync"
import type { UnpublishRoadmapState } from "./use-unpublish-roadmap"

export interface RoadmapPublishingProps {
  /** The roadmap as last read. */
  roadmap: Roadmap
  /** The roadmap's saved items as last read, for `2A2`'s zero-items disclosure. */
  items: readonly RoadmapItem[] | undefined
  /** The page's items (`usePageItems`), which the review draws an order's items from. */
  pageItems: readonly PageItem[]
  /** The roadmap's heading, where focus goes once a review leaves nothing to publish. */
  heading: RefObject<HTMLElement | null>
  /** Ref for the primary Save / Publish foot button (for `D8` Return to draft to save focus). */
  saveButtonRef?: RefObject<HTMLButtonElement | null> | undefined
  publishedState: PublishedState
  /** API-mode `2C2` post-save `Publish now…` shortcut state. */
  publishSnapshot: PublishSnapshotState
  /** API-mode `More -> Unpublish roadmap` state (`STY-218` D5). */
  unpublishRoadmap: UnpublishRoadmapState
  /** API-mode private-edit sync state and actions; its controller is `null` in Sheets mode. */
  scratchSync: RoadmapScratchSync
  /** The title as shown, including pending edits. */
  title: LocalisedText
}

/**
 * Renders the dialog for publishing or unpublishing the roadmap and shows the
 * outcome at the foot of its page (`PinnedFoot`, STY-052). In API mode, also shows
 * Journey 1 (`1A1`–`1A6`) private-edit sync status, recovery alerts and confirmed
 * discard through `ScratchSyncController` (STY-186); in Google Sheets mode, preserves
 * the existing pending-changes bar and discard dialog untouched.
 */
export function RoadmapPublishing({
  roadmap,
  items,
  pageItems,
  heading,
  saveButtonRef,
  publishedState,
  publishSnapshot,
  unpublishRoadmap,
  scratchSync,
  title,
}: RoadmapPublishingProps) {
  const { t } = useTranslation()
  const tenantSlug = use(RoadmapScopeContext)
  const { draftSession } = useHeldState()
  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()
  const { controller, snapshot: scratchSnapshot } = scratchSync
  const draftMode = controller !== null

  const [confirming, setConfirming] = useState(false)
  // Step inside `SaveDraftDialog`: `"draft"` (`2A1`) or `"publish"` (`2A2`, STY-217).
  const [draftStep, setDraftStep] = useState<SaveDraftStep>("draft")
  const [enteredPublishFromDraft, setEnteredPublishFromDraft] = useState(false)
  // What the dialog listed when it was confirmed: set then, dropped when it is next asked.
  const [confirmed, setConfirmed] = useState<RoadmapChanges | null>(null)
  // Google Sheets "Mark as updated today" choice (reset on every dialog open).
  const [sheetsMarkUpdated, setSheetsMarkUpdated] = useState(false)
  const changes = snapshot.changes.get(roadmap.id)
  const count = countChanges(changes)
  const publishing = snapshot.publishing.has(roadmap.id)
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
  const [discardMode, setDiscardMode] = useState<DiscardDialogVariant | null>(
    null,
  )
  const [discardBusy, setDiscardBusy] = useState(false)
  const [forbiddenDismissed, setForbiddenDismissed] = useState(false)
  const [announcement, setAnnouncement] = useState<{
    readonly serial: number
    readonly text: string
  }>()
  // Open until closed, though deciding the last field drops the refusal it reviews.
  const [reviewing, setReviewing] = useState(false)
  // "Publish changes" / "Save to shared draft" in the review: reopens the save dialog.
  const publishAfterReviewRef = useRef(false)
  // Original trigger when `SaveDraftDialog` opens from `2B1` `▾` or `PublishSnapshotDialog`.
  const draftReturnToRef = useRef<HTMLElement | null>(null)
  const outcomeNoticeRef = useRef<HTMLDivElement>(null)
  const publishedStateNoticeRef = useRef<HTMLDivElement>(null)
  const publishSnapshotNoticeRef = useRef<HTMLDivElement>(null)
  const unpublishNoticeRef = useRef<HTMLDivElement>(null)
  const scratchNoticeRef = useRef<HTMLDivElement>(null)
  const discardButtonRef = useRef<HTMLButtonElement>(null)
  const fallbackPublishButtonRef = useRef<HTMLButtonElement>(null)
  const publishButtonRef = saveButtonRef ?? fallbackPublishButtonRef
  const moreButtonRef = useRef<HTMLButtonElement>(null)
  const discardFocusRef = useRef<(() => HTMLElement | null) | null>(null)
  const prevScratchPhaseRef = useRef<ScratchSyncPhase | null>(
    scratchSnapshot?.phase ?? null,
  )
  const wasLoadingLatestRef = useRef(false)

  const outcome = snapshot.notices.get(roadmap.id)
  const action = editAction(roadmap, draftMode)
  const sheetsAction = publishAction(roadmap)
  const canDiscard = discardable(snapshot, roadmap.id)
  // The store keeps a refusal only while it has something to say.
  const refused = outcome?.kind === "refused" ? outcome : null
  const open = refused ? openConflicts(refused.conflicts, changes) : []
  const deciding = open.length > 0

  const scratchPhase = scratchSnapshot?.phase ?? null
  const generation = scratchSnapshot?.generation ?? 0
  const { publishHeld: scratchHoldsPublish, discardHeld: scratchHoldsDiscard } =
    scratchSync

  const canSaveAndPublish = roadmap.canEdit && roadmap.canPublish
  const pinnedPublish = pinnedDraftPublish(outcome)
  const pinnedAlreadyPublished =
    pinnedPublish !== undefined &&
    roadmap.draftStatus?.publication?.snapshotId === pinnedPublish.snapshotId
  const canPublishNow =
    draftMode &&
    roadmap.canPublish &&
    pinnedPublish !== undefined &&
    !pinnedAlreadyPublished
  const alreadyMatchesPublished =
    publicationState(roadmap)?.kind === "up-to-date"

  // Reset dismissed state when leaving `forbidden` so a future access loss always shows 1A4.
  if (forbiddenDismissed && scratchPhase !== "forbidden") {
    setForbiddenDismissed(false)
  }

  // A read or background sync failure can remove the last edit, edit access, or the right
  // to publish right now (DEF-010, STY-181, STY-186): close unconfirmed dialogs so the
  // foot alert is uncovered and focusable. Confirmed dialogs stay mounted until settled.
  if (
    confirming &&
    !confirmed &&
    (count === 0 ||
      !roadmap.canEdit ||
      scratchHoldsPublish ||
      (draftMode && draftStep === "publish" && !roadmap.canPublish))
  ) {
    setConfirming(false)
  }
  if (reviewing && !roadmap.canEdit) setReviewing(false)

  // STY-187 D9: clear stale `2C2` post-save notice when the controller resets/lets go or
  // live cache shows the saved snapshot is already published (kept in an effect so store
  // subscribers are never mutated during render).
  const prevGenerationRef = useRef({ controller, generation })
  useEffect(() => {
    const prev = prevGenerationRef.current
    prevGenerationRef.current = { controller, generation }
    if (prev.controller !== controller || prev.generation !== generation) {
      store.clearDraftNotice(roadmap.id)
      return
    }
    if (pinnedAlreadyPublished) {
      store.clearDraftNotice(roadmap.id, pinnedPublish.snapshotId)
    }
  }, [
    controller,
    generation,
    pinnedAlreadyPublished,
    pinnedPublish,
    roadmap.id,
    store,
  ])

  const announce = (text: string) => {
    setAnnouncement((last) => ({ serial: (last?.serial ?? 0) + 1, text }))
  }

  // Polite live announcements when API-mode sync recovers from a failure or Load latest completes.
  useEffect(() => {
    const prev = prevScratchPhaseRef.current
    prevScratchPhaseRef.current = scratchPhase
    if (controller === null) return

    if (
      wasLoadingLatestRef.current &&
      scratchPhase === "synced" &&
      prev !== "synced"
    ) {
      wasLoadingLatestRef.current = false
      announce(t("roadmaps.privateEdits.announcements.loadedLatest"))
      return
    }
    if (
      scratchPhase === "synced" &&
      (prev === "sync-failed" ||
        prev === "load-failed" ||
        prev === "sync-invalid")
    ) {
      announce(t("roadmaps.privateEdits.announcements.synced"))
    }
  }, [controller, scratchPhase, t])

  // Focus Discard while edits remain, then the heading once the bar is gone.
  const footFocusTarget = () => discardButtonRef.current ?? heading.current
  const dismissOutcome = () => {
    store.clearNotice(roadmap.id)
    if (!roadmap.canEdit && outcome?.kind !== "published") {
      footFocusTarget()?.focus()
    }
  }
  const dismissStateFailure = () => {
    publishedState.dismissNotice()
    footFocusTarget()?.focus()
  }
  const dismissSnapshotNotice = () => {
    publishSnapshot.dismissNotice()
    if (!roadmap.canEdit && publishSnapshot.notice?.kind !== "published") {
      footFocusTarget()?.focus()
    }
  }
  const dismissUnpublishNotice = () => {
    unpublishRoadmap.dismissNotice()
    if (!roadmap.canEdit && unpublishRoadmap.notice?.kind !== "unpublished") {
      footFocusTarget()?.focus()
    }
  }

  // A confirmation (including `2C2` / `saved-not-published` `Publish now…`, STY-187 D13,
  // STY-188 D11, STY-229 D1) is for the page it was given on and clears on leave.
  useEffect(
    () => () => {
      if (store.getSnapshot().notices.get(roadmap.id)?.kind === "published") {
        store.clearNotice(roadmap.id)
      }
      store.clearDraftNotice(roadmap.id)
    },
    [store, roadmap.id],
  )

  const decide = (resolve: typeof keepMine) => (conflict: Conflict) => {
    store.update(roadmap.id, (pending) => resolve(pending, conflict))
  }

  const confirmDraft = (step: SaveDraftStep) => {
    if (!roadmap.canEdit || scratchHoldsPublish) return
    if (step === "publish" && !roadmap.canPublish) return
    publishSnapshot.dismissNotice()
    unpublishRoadmap.dismissNotice()
    setConfirmed(changes ?? NO_CHANGES)
    void publish(
      draftInputs.markUpdated ? localToday() : undefined,
      draftInputs.note,
      step === "publish" ? "save-and-publish" : "save-draft",
    ).finally(() => {
      setConfirming(false)
    })
  }

  const confirmSheets = () => {
    if (!roadmap.canEdit) return
    setConfirmed(changes ?? NO_CHANGES)
    void publish(sheetsMarkUpdated ? localToday() : undefined).finally(() => {
      setConfirming(false)
    })
  }

  const openDraftDialog = (
    step: SaveDraftStep,
    returnTo: HTMLElement | null,
  ) => {
    draftReturnToRef.current = returnTo
    setDraftStep(step)
    setEnteredPublishFromDraft(false)
    // Sheets mode resets "Mark as updated today" on open; API mode keeps note & tick across Cancel (D10).
    if (!draftMode) setSheetsMarkUpdated(false)
    setConfirmed(null)
    setConfirming(true)
  }

  const ask = useSessionAction(() => {
    if (!roadmap.canEdit || scratchHoldsPublish) return
    openDraftDialog("draft", null)
  })

  const askSaveAndPublish = useSessionAction(() => {
    if (!canSaveAndPublish || scratchHoldsPublish || count === 0) return
    openDraftDialog("publish", moreButtonRef.current)
  })

  const openOrdinaryDiscard = () => {
    if (!canDiscard || scratchHoldsDiscard) return
    discardFocusRef.current = null
    if (controller === null) {
      setDiscardMode("sheets")
      return
    }
    setDiscardMode(
      scratchPhase === "forbidden" || !roadmap.canEdit ? "tab-only" : "api",
    )
  }

  const openUnreadableDiscard = () => {
    if (controller === null || scratchPhase !== "unreadable") return
    discardFocusRef.current = null
    setDiscardMode("unreadable")
  }

  const handleConfirmDiscard = async () => {
    if (discardMode === null || discardBusy) return
    if (controller === null) {
      if (canDiscard) {
        store.discard(roadmap.id)
        if (!roadmap.canEdit) {
          store.clearNotice(roadmap.id)
          publishedState.dismissNotice()
        }
      }
      setDiscardMode(null)
      return
    }

    const mode = discardMode
    setDiscardBusy(true)
    const request =
      mode === "unreadable"
        ? controller.discardUnreadable()
        : controller.discard()

    await request
      .then((result) => {
        switch (result.status) {
          case "discarded":
            draftInputs.clear()
            if (mode === "tab-only" || !roadmap.canEdit) {
              store.clearNotice(roadmap.id)
              publishedState.dismissNotice()
              publishSnapshot.dismissNotice()
              unpublishRoadmap.dismissNotice()
              setForbiddenDismissed(true)
              announce(
                t("roadmaps.privateEdits.announcements.discardedTabOnly"),
              )
            } else {
              announce(t("roadmaps.privateEdits.announcements.discarded"))
            }
            discardFocusRef.current = () => heading.current
            break
          case "already-saved":
            draftInputs.clear()
            announce(t("roadmaps.privateEdits.announcements.alreadySaved"))
            discardFocusRef.current = () => heading.current
            break
          case "version-conflict":
            discardFocusRef.current = () =>
              scratchNoticeRef.current ?? footFocusTarget()
            break
          default:
            discardFocusRef.current = () => footFocusTarget()
            break
        }
      })
      .catch(() => {
        discardFocusRef.current = () =>
          scratchNoticeRef.current ?? footFocusTarget()
      })
      .finally(() => {
        setDiscardBusy(false)
        setDiscardMode(null)
      })
  }

  const handleLoadLatest = () => {
    wasLoadingLatestRef.current = true
    void scratchSync.loadLatest().then(() => {
      if (controller?.getSnapshot().phase !== "synced") {
        wasLoadingLatestRef.current = false
      }
    })
  }

  const handleRetry = useSessionAction(() => {
    if (!controller) return
    void controller.retry()
  })

  const footTone = roadmapFootTone({
    phase: scratchPhase,
    draftMode,
    outcomeKind: outcome?.kind,
    publishSnapshotKind: publishSnapshot.notice?.kind,
    unpublishKind: unpublishRoadmap.notice?.kind,
  })

  const outcomeAtomicTag =
    (outcome?.kind === "published" || outcome?.kind === "failed") &&
    outcome.savedAndPublished
      ? "atomic"
      : ""
  const outcomeNoticeKey = outcome
    ? `${outcome.kind}-${String(publishing)}-${pinnedPublish?.snapshotId ?? ""}-${outcomeAtomicTag}`
    : ""

  return (
    <>
      {controller !== null && (
        <p role="status" aria-atomic="true" className="sr-only">
          <span key={announcement?.serial}>{announcement?.text}</span>
        </p>
      )}
      <PinnedFoot
        tone={footTone}
        notices={
          <>
            {controller !== null && scratchSnapshot !== null && (
              <ScratchSyncNotice
                ref={scratchNoticeRef}
                snapshot={scratchSnapshot}
                pendingCount={count}
                forbiddenDismissed={forbiddenDismissed}
                loadingLatest={scratchSync.loadingLatest}
                refreshing={scratchSync.refreshing}
                onRetry={handleRetry}
                onLoadLatest={handleLoadLatest}
                onRefresh={() => {
                  void scratchSync.refresh()
                }}
                onDiscardUnreadable={openUnreadableDiscard}
                onDismissForbidden={() => {
                  setForbiddenDismissed(true)
                  footFocusTarget()?.focus()
                }}
                onDismissOrphans={() => {
                  controller.dismissDroppedOrphans()
                  footFocusTarget()?.focus()
                }}
              />
            )}
            {!draftMode && publishedState.notice && (
              <PublishedStateNotice
                ref={publishedStateNoticeRef}
                notice={publishedState.notice}
                title={title}
                onDismiss={
                  !roadmap.canEdit && publishedState.notice.kind === "failed"
                    ? dismissStateFailure
                    : publishedState.dismissNotice
                }
              />
            )}
            {draftMode && unpublishRoadmap.notice && (
              <UnpublishRoadmapNotice
                ref={unpublishNoticeRef}
                notice={unpublishRoadmap.notice}
                title={title}
                onDismiss={dismissUnpublishNotice}
              />
            )}
            {draftMode && publishSnapshot.notice && (
              <PublishSnapshotNotice
                ref={publishSnapshotNoticeRef}
                notice={publishSnapshot.notice}
                title={title}
                onDismiss={dismissSnapshotNotice}
              />
            )}
            {refused && (
              <RefusalNotice
                ref={outcomeNoticeRef}
                action={action}
                deciding={deciding}
                removed={refused.removed}
                hasPendingChanges={count > 0}
                onReview={
                  roadmap.canEdit && !scratchSync.editingHold.held
                    ? () => {
                        setReviewing(true)
                      }
                    : null
                }
                onDismiss={dismissOutcome}
              />
            )}
            {outcome && outcome.kind !== "refused" && (
              <PublishOutcomeNotice
                // Each publish's notice is new: announced again, with a dwell of its own.
                key={outcomeNoticeKey}
                ref={outcomeNoticeRef}
                notice={outcome}
                roadmapPublished={roadmap.published}
                publishedAt={roadmap.draftStatus?.publication?.publishedAt}
                alreadyMatchesPublished={alreadyMatchesPublished}
                canPublishNow={canPublishNow}
                onPublishNow={publishSnapshot.askPinned}
                onDismiss={dismissOutcome}
              />
            )}
          </>
        }
        bar={
          (count > 0 || publishing) &&
          (draftMode && scratchSnapshot !== null ? (
            <PrivateEditsBar
              count={count}
              status={{
                phase: scratchSnapshot.phase,
                updatedAt: scratchSnapshot.updatedAt,
                version: scratchSnapshot.version,
              }}
              discardButton={discardButtonRef}
              saveButton={publishButtonRef}
              moreButton={moreButtonRef}
              saveHeld={publishing || deciding || scratchHoldsPublish}
              saving={publishing}
              discardHeld={!canDiscard || scratchHoldsDiscard}
              onSave={roadmap.canEdit ? ask : null}
              onSaveAndPublish={canSaveAndPublish ? askSaveAndPublish : null}
              onDiscard={openOrdinaryDiscard}
            />
          ) : (
            <PendingBar
              action={sheetsAction}
              count={count}
              discardButton={discardButtonRef}
              publishButton={publishButtonRef}
              publishHeld={publishing || deciding}
              publishing={publishing}
              discardHeld={!canDiscard}
              onPublish={roadmap.canEdit ? ask : null}
              onDiscard={openOrdinaryDiscard}
            />
          ))
        }
      />
      {!draftMode && (
        <PublishedStateDialog
          state={publishedState}
          title={title}
          // Its own notice, or the refusal of the changes it sent (D21).
          notice={() =>
            publishedStateNoticeRef.current ??
            outcomeNoticeRef.current ??
            scratchNoticeRef.current
          }
          returnTo={() => (roadmap.canPublish ? null : footFocusTarget())}
        />
      )}
      {draftMode && (
        <UnpublishRoadmapDialog
          state={unpublishRoadmap}
          title={title}
          notice={() => unpublishNoticeRef.current ?? scratchNoticeRef.current}
          returnTo={() => (roadmap.canPublish ? null : footFocusTarget())}
        />
      )}
      {draftMode && (
        <PublishSnapshotDialog
          state={publishSnapshot}
          title={title}
          notice={() =>
            publishSnapshotNoticeRef.current ?? scratchNoticeRef.current
          }
          returnTo={() => (roadmap.canPublish ? null : footFocusTarget())}
        />
      )}
      <ConflictReviewDialog
        open={reviewing}
        onClose={() => {
          setReviewing(false)
        }}
        // Undecided, back to "Review the changes"; decided, to Publish, or to the
        // roadmap's title once nothing is left (D16, D18, D22).
        finalFocus={() =>
          !roadmap.canEdit
            ? (outcomeNoticeRef.current ?? footFocusTarget() ?? true)
            : deciding
              ? true
              : (publishButtonRef.current ?? heading.current ?? true)
        }
        action={action}
        conflicts={open}
        pageItems={pageItems}
        removed={refused?.removed ?? []}
        hasPendingChanges={count > 0}
        onKeepMine={decide(keepMine)}
        onUseTheirs={decide(takeTheirs)}
        onPublish={() => {
          publishAfterReviewRef.current = true
          setReviewing(false)
        }}
        onClosed={() => {
          if (!publishAfterReviewRef.current) return
          publishAfterReviewRef.current = false
          ask(publishButtonRef.current)
        }}
      />
      {draftMode ? (
        <SaveDraftDialog
          open={confirming}
          step={draftStep}
          enteredFromDraft={enteredPublishFromDraft}
          title={title}
          canPublish={roadmap.canPublish}
          noItems={
            items !== undefined && publishesNoItems(items, confirmed ?? changes)
          }
          changes={confirmed ?? changes ?? NO_CHANGES}
          roadmapPublished={roadmap.published}
          publishedAt={roadmap.draftStatus?.publication?.publishedAt}
          publishing={publishing}
          note={draftInputs.note}
          onNoteChange={draftInputs.setNote}
          markUpdated={draftInputs.markUpdated}
          onMarkUpdatedChange={draftInputs.setMarkUpdated}
          notice={() => outcomeNoticeRef.current ?? scratchNoticeRef.current}
          returnTo={() =>
            draftReturnToRef.current?.isConnected
              ? draftReturnToRef.current
              : (publishButtonRef.current ?? footFocusTarget())
          }
          onStepChange={(next) => {
            setDraftStep(next)
            setEnteredPublishFromDraft(next === "publish")
          }}
          onConfirm={confirmDraft}
          onCancel={() => {
            setConfirming(false)
          }}
        />
      ) : (
        <PublishDialog
          open={confirming}
          action={sheetsAction}
          changes={confirmed ?? changes ?? NO_CHANGES}
          publishing={publishing}
          markUpdated={sheetsMarkUpdated}
          onMarkUpdatedChange={setSheetsMarkUpdated}
          notice={() => outcomeNoticeRef.current ?? scratchNoticeRef.current}
          returnTo={() => publishButtonRef.current ?? footFocusTarget()}
          onConfirm={confirmSheets}
          onCancel={() => {
            setConfirming(false)
          }}
        />
      )}
      <DiscardDialog
        open={discardMode !== null}
        variant={discardMode ?? "sheets"}
        busy={discardBusy}
        finalFocus={() =>
          discardFocusRef.current?.() ?? footFocusTarget() ?? true
        }
        onDiscard={() => {
          void handleConfirmDiscard()
        }}
        onCancel={() => {
          if (!discardBusy) setDiscardMode(null)
        }}
      />
    </>
  )
}
