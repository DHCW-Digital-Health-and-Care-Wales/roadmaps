import { type RefObject, useRef } from "react"

import { PinnedFoot } from "@/components/layout/pinned-foot"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { publicationState, type Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { ConflictReviewDialog } from "./conflict-review-dialog"
import { openConflicts } from "./conflicts"
import { DiscardDialog } from "./discard-dialog"
import type { PageItem } from "./page-items"
import { PendingBar } from "./pending-bar"
import { countChanges, publishesNoItems } from "./pending-changes"
import { usePendingChanges } from "./pending-changes-context"
import {
  discardable,
  editAction,
  type PendingChangesSnapshot,
  type PinnedDraftPublish,
  pinnedDraftPublish,
  publishAction,
  type PublishNotice,
} from "./pending-changes-store"
import { PrivateEditsBar } from "./private-edits-bar"
import { PublishDialog } from "./publish-dialog"
import { PublishOutcomeNotice } from "./publish-outcome-notice"
import { PublishSnapshotDialog } from "./publish-snapshot-dialog"
import { PublishSnapshotNotice } from "./publish-snapshot-notice"
import { PublishedStateDialog } from "./published-state-dialog"
import { PublishedStateNotice } from "./published-state-notice"
import { RefusalNotice } from "./refusal-notice"
import { SaveDraftDialog } from "./save-draft-dialog"
import { ScratchSyncNotice } from "./scratch-sync-notice"
import { roadmapFootTone } from "./scratch-sync-policy"
import { UnpublishRoadmapDialog } from "./unpublish-roadmap-dialog"
import { UnpublishRoadmapNotice } from "./unpublish-roadmap-notice"
import {
  type PublishConfirmation,
  usePublishConfirmation,
} from "./use-publish-confirmation"
import type { PublishSnapshotState } from "./use-publish-snapshot"
import type { PublishedState } from "./use-published-state"
import { usePublishingNotices } from "./use-publishing-notices"
import { type RoadmapDiscard, useRoadmapDiscard } from "./use-roadmap-discard"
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
  saveButtonRef: RefObject<HTMLButtonElement | null>
  /** Google Sheets-mode published-state toggle (`EPC-028`: retires with Sheets mode). */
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

function derivePublishingState(
  roadmap: Roadmap,
  snapshot: PendingChangesSnapshot,
  draftMode: boolean,
) {
  const changes = snapshot.changes.get(roadmap.id)
  const count = countChanges(changes)
  const publishing = snapshot.publishing.has(roadmap.id)
  const outcome = snapshot.notices.get(roadmap.id)
  // The store keeps a refusal only while it has something to say.
  const refused = outcome?.kind === "refused" ? outcome : null
  const open = refused ? openConflicts(refused.conflicts, changes) : []
  const pinnedPublish = pinnedDraftPublish(outcome)
  const pinnedAlreadyPublished =
    pinnedPublish !== undefined &&
    roadmap.draftStatus?.publication?.snapshotId === pinnedPublish.snapshotId
  return {
    changes,
    count,
    publishing,
    outcome,
    action: editAction(roadmap, draftMode),
    // EPC-028: Google Sheets-mode action label (retires with Sheets mode).
    sheetsAction: publishAction(roadmap),
    canDiscard: discardable(snapshot, roadmap.id),
    refused,
    open,
    deciding: open.length > 0,
    canSaveAndPublish: roadmap.canEdit && roadmap.canPublish,
    pinnedPublish,
    pinnedAlreadyPublished,
    canPublishNow:
      draftMode &&
      roadmap.canPublish &&
      pinnedPublish !== undefined &&
      !pinnedAlreadyPublished,
    alreadyMatchesPublished: publicationState(roadmap)?.kind === "up-to-date",
  }
}

type PublishingView = ReturnType<typeof derivePublishingState>

function outcomeNoticeKey(
  outcome: PublishNotice,
  publishing: boolean,
  pinnedPublish: PinnedDraftPublish | undefined,
): string {
  const atomicTag =
    (outcome.kind === "published" || outcome.kind === "failed") &&
    outcome.savedAndPublished
      ? "atomic"
      : ""
  return `${outcome.kind}-${String(publishing)}-${pinnedPublish?.snapshotId ?? ""}-${atomicTag}`
}

function conflictReviewFinalFocus({
  canEdit,
  deciding,
  outcomeNotice,
  footFocusTarget,
  saveButton,
  heading,
}: {
  readonly canEdit: boolean
  readonly deciding: boolean
  readonly outcomeNotice: () => HTMLElement | null
  readonly footFocusTarget: () => HTMLElement | null
  readonly saveButton: HTMLElement | null
  readonly heading: HTMLElement | null
}): HTMLElement | boolean {
  if (!canEdit) return outcomeNotice() ?? footFocusTarget() ?? true
  if (deciding) return true
  return saveButton ?? heading ?? true
}

function RoadmapPublishingBar({
  draftMode,
  view,
  canEdit,
  scratchSync,
  discardButtonRef,
  saveButtonRef,
  moreButtonRef,
  confirmation,
  discard,
}: {
  readonly draftMode: boolean
  readonly view: PublishingView
  readonly canEdit: boolean
  readonly scratchSync: RoadmapScratchSync
  readonly discardButtonRef: RefObject<HTMLButtonElement | null>
  readonly saveButtonRef: RefObject<HTMLButtonElement | null>
  readonly moreButtonRef: RefObject<HTMLButtonElement | null>
  readonly confirmation: PublishConfirmation
  readonly discard: RoadmapDiscard
}) {
  if (view.count === 0 && !view.publishing) return null
  if (draftMode && scratchSync.snapshot !== null) {
    return (
      <PrivateEditsBar
        count={view.count}
        status={{
          phase: scratchSync.snapshot.phase,
          updatedAt: scratchSync.snapshot.updatedAt,
          version: scratchSync.snapshot.version,
        }}
        discardButton={discardButtonRef}
        saveButton={saveButtonRef}
        moreButton={moreButtonRef}
        saveHeld={view.publishing || view.deciding || scratchSync.publishHeld}
        saving={view.publishing}
        discardHeld={!view.canDiscard || scratchSync.discardHeld}
        onSave={canEdit ? confirmation.ask : null}
        onSaveAndPublish={
          view.canSaveAndPublish ? confirmation.askSaveAndPublish : null
        }
        onDiscard={discard.openOrdinaryDiscard}
      />
    )
  }
  // EPC-028: Google Sheets-mode pending-changes bar (retires with Sheets mode).
  return (
    <PendingBar
      action={view.sheetsAction}
      count={view.count}
      discardButton={discardButtonRef}
      publishButton={saveButtonRef}
      publishHeld={view.publishing || view.deciding}
      publishing={view.publishing}
      discardHeld={!view.canDiscard}
      onPublish={canEdit ? confirmation.ask : null}
      onDiscard={discard.openOrdinaryDiscard}
    />
  )
}

interface DialogNoticeGetters {
  readonly outcome: () => HTMLElement | null
  readonly saveDialog: () => HTMLElement | null
  readonly publishedStateDialog: () => HTMLElement | null
  readonly unpublishDialog: () => HTMLElement | null
  readonly publishSnapshotDialog: () => HTMLElement | null
}

function RoadmapPublishingDialogs({
  roadmap,
  items,
  pageItems,
  heading,
  saveButtonRef,
  publishedState,
  publishSnapshot,
  unpublishRoadmap,
  title,
  draftMode,
  view,
  confirmation,
  discard,
  noticeGetters,
  footFocusTarget,
}: Omit<RoadmapPublishingProps, "scratchSync"> & {
  readonly draftMode: boolean
  readonly view: PublishingView
  readonly confirmation: PublishConfirmation
  readonly discard: RoadmapDiscard
  readonly noticeGetters: DialogNoticeGetters
  readonly footFocusTarget: () => HTMLElement | null
}) {
  const publishReturnTarget = () =>
    roadmap.canPublish ? null : footFocusTarget()
  const shownChanges = confirmation.confirmed ?? view.changes ?? NO_CHANGES

  return (
    <>
      {/* EPC-028: Google Sheets-mode published-state dialog (retires with Sheets mode). */}
      {!draftMode && (
        <PublishedStateDialog
          state={publishedState}
          title={title}
          // Its own notice, or the refusal of the changes it sent (D21).
          notice={noticeGetters.publishedStateDialog}
          returnTo={publishReturnTarget}
        />
      )}
      {draftMode && (
        <UnpublishRoadmapDialog
          state={unpublishRoadmap}
          title={title}
          notice={noticeGetters.unpublishDialog}
          returnTo={publishReturnTarget}
        />
      )}
      {draftMode && (
        <PublishSnapshotDialog
          state={publishSnapshot}
          title={title}
          notice={noticeGetters.publishSnapshotDialog}
          returnTo={publishReturnTarget}
        />
      )}
      <ConflictReviewDialog
        open={confirmation.reviewing}
        onClose={confirmation.closeReview}
        // Undecided, back to "Review the changes"; decided, to Publish, or to the
        // roadmap's title once nothing is left (D16, D18, D22).
        finalFocus={() =>
          conflictReviewFinalFocus({
            canEdit: roadmap.canEdit,
            deciding: view.deciding,
            outcomeNotice: noticeGetters.outcome,
            footFocusTarget,
            saveButton: saveButtonRef.current,
            heading: heading.current,
          })
        }
        action={view.action}
        conflicts={view.open}
        pageItems={pageItems}
        removed={view.refused?.removed ?? []}
        hasPendingChanges={view.count > 0}
        onKeepMine={confirmation.keepMineConflict}
        onUseTheirs={confirmation.takeTheirsConflict}
        onPublish={confirmation.publishAfterReview}
        onClosed={confirmation.onReviewClosed}
      />
      {draftMode ? (
        <SaveDraftDialog
          open={confirmation.confirming}
          step={confirmation.draftStep}
          enteredFromDraft={confirmation.enteredPublishFromDraft}
          title={title}
          canPublish={roadmap.canPublish}
          noItems={
            items !== undefined &&
            publishesNoItems(items, confirmation.confirmed ?? view.changes)
          }
          changes={shownChanges}
          roadmapPublished={roadmap.published}
          publishedAt={roadmap.draftStatus?.publication?.publishedAt}
          publishing={view.publishing}
          note={confirmation.draftInputs.note}
          onNoteChange={confirmation.draftInputs.setNote}
          markUpdated={confirmation.draftInputs.markUpdated}
          onMarkUpdatedChange={confirmation.draftInputs.setMarkUpdated}
          notice={noticeGetters.saveDialog}
          returnTo={confirmation.draftReturnTo}
          onStepChange={confirmation.onStepChange}
          onConfirm={confirmation.confirmDraft}
          onCancel={confirmation.cancelConfirm}
        />
      ) : (
        // EPC-028: Google Sheets-mode publish dialog (retires with Sheets mode).
        <PublishDialog
          open={confirmation.confirming}
          action={view.sheetsAction}
          changes={shownChanges}
          publishing={view.publishing}
          markUpdated={confirmation.sheetsMarkUpdated}
          onMarkUpdatedChange={confirmation.setSheetsMarkUpdated}
          notice={noticeGetters.saveDialog}
          returnTo={confirmation.sheetsReturnTo}
          onConfirm={confirmation.confirmSheets}
          onCancel={confirmation.cancelConfirm}
        />
      )}
      {/* EPC-028: `"sheets"` fallback variant retires with Sheets mode. */}
      <DiscardDialog
        open={discard.discardMode !== null}
        variant={discard.discardMode ?? "sheets"}
        busy={discard.discardBusy}
        finalFocus={discard.finalFocus}
        onDiscard={discard.confirmDiscard}
        onCancel={discard.cancelDiscard}
      />
    </>
  )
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
  const snapshot = usePendingChanges()
  const { controller, snapshot: scratchSnapshot } = scratchSync
  const draftMode = controller !== null
  const view = derivePublishingState(roadmap, snapshot, draftMode)

  const outcomeNoticeRef = useRef<HTMLDivElement>(null)
  const publishedStateNoticeRef = useRef<HTMLDivElement>(null)
  const publishSnapshotNoticeRef = useRef<HTMLDivElement>(null)
  const unpublishNoticeRef = useRef<HTMLDivElement>(null)
  const scratchNoticeRef = useRef<HTMLDivElement>(null)
  const discardButtonRef = useRef<HTMLButtonElement>(null)
  const moreButtonRef = useRef<HTMLButtonElement>(null)
  // Focus Discard while edits remain, then the heading once the bar is gone.
  const footFocusTarget = () => discardButtonRef.current ?? heading.current

  const confirmation = usePublishConfirmation({
    roadmap,
    changes: view.changes,
    count: view.count,
    publishing: view.publishing,
    scratchSync,
    publishSnapshot,
    unpublishRoadmap,
    saveButtonRef,
    moreButtonRef,
    footFocusTarget,
  })
  const notices = usePublishingNotices({
    roadmap,
    scratchSync,
    outcome: view.outcome,
    pinnedPublish: view.pinnedPublish,
    pinnedAlreadyPublished: view.pinnedAlreadyPublished,
    publishSnapshot,
    unpublishRoadmap,
    footFocusTarget,
  })
  const discard = useRoadmapDiscard({
    roadmap,
    canDiscard: view.canDiscard,
    scratchSync,
    heading,
    // EPC-028: Google Sheets-mode notice dismissal callback (retires with Sheets mode).
    dismissPublishedStateNotice: publishedState.dismissNotice,
    publishSnapshot,
    unpublishRoadmap,
    clearDraftInputs: confirmation.draftInputs.clear,
    announce: notices.announce,
    markForbiddenDismissed: notices.markForbiddenDismissed,
    scratchNotice: () => scratchNoticeRef.current,
    footFocusTarget,
  })

  const footTone = roadmapFootTone({
    phase: scratchSnapshot?.phase ?? null,
    draftMode,
    outcomeKind: view.outcome?.kind,
    publishSnapshotKind: publishSnapshot.notice?.kind,
    unpublishKind: unpublishRoadmap.notice?.kind,
  })

  const noticeGetters: DialogNoticeGetters = {
    outcome: () => outcomeNoticeRef.current,
    saveDialog: () => outcomeNoticeRef.current ?? scratchNoticeRef.current,
    // EPC-028: Google Sheets-mode published-state dialog notice target.
    publishedStateDialog: () =>
      publishedStateNoticeRef.current ??
      outcomeNoticeRef.current ??
      scratchNoticeRef.current,
    unpublishDialog: () =>
      unpublishNoticeRef.current ?? scratchNoticeRef.current,
    publishSnapshotDialog: () =>
      publishSnapshotNoticeRef.current ?? scratchNoticeRef.current,
  }

  return (
    <>
      {controller !== null && (
        <p role="status" aria-atomic="true" className="sr-only">
          <span key={notices.announcement?.serial}>
            {notices.announcement?.text}
          </span>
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
                pendingCount={view.count}
                forbiddenDismissed={notices.forbiddenDismissed}
                loadingLatest={scratchSync.loadingLatest}
                refreshing={scratchSync.refreshing}
                onRetry={notices.handleRetry}
                onLoadLatest={notices.handleLoadLatest}
                onRefresh={() => {
                  void scratchSync.refresh()
                }}
                onDiscardUnreadable={discard.openUnreadableDiscard}
                onDismissForbidden={notices.dismissForbidden}
                onDismissOrphans={notices.dismissOrphans}
              />
            )}
            {/* EPC-028: Google Sheets-mode published-state notice (retires with Sheets mode). */}
            {!draftMode && publishedState.notice && (
              <PublishedStateNotice
                ref={publishedStateNoticeRef}
                notice={publishedState.notice}
                title={title}
                onDismiss={
                  !roadmap.canEdit && publishedState.notice.kind === "failed"
                    ? () => {
                        publishedState.dismissNotice()
                        footFocusTarget()?.focus()
                      }
                    : publishedState.dismissNotice
                }
              />
            )}
            {draftMode && unpublishRoadmap.notice && (
              <UnpublishRoadmapNotice
                ref={unpublishNoticeRef}
                notice={unpublishRoadmap.notice}
                title={title}
                onDismiss={notices.dismissUnpublishNotice}
              />
            )}
            {draftMode && publishSnapshot.notice && (
              <PublishSnapshotNotice
                ref={publishSnapshotNoticeRef}
                notice={publishSnapshot.notice}
                title={title}
                onDismiss={notices.dismissSnapshotNotice}
              />
            )}
            {view.refused && (
              <RefusalNotice
                ref={outcomeNoticeRef}
                action={view.action}
                deciding={view.deciding}
                removed={view.refused.removed}
                hasPendingChanges={view.count > 0}
                onReview={
                  roadmap.canEdit && !scratchSync.editingHold.held
                    ? confirmation.openReview
                    : null
                }
                onDismiss={notices.dismissOutcome}
              />
            )}
            {view.outcome && view.outcome.kind !== "refused" && (
              <PublishOutcomeNotice
                // Each publish's notice is new: announced again, with a dwell of its own.
                key={outcomeNoticeKey(
                  view.outcome,
                  view.publishing,
                  view.pinnedPublish,
                )}
                ref={outcomeNoticeRef}
                notice={view.outcome}
                roadmapPublished={roadmap.published}
                publishedAt={roadmap.draftStatus?.publication?.publishedAt}
                alreadyMatchesPublished={view.alreadyMatchesPublished}
                canPublishNow={view.canPublishNow}
                onPublishNow={publishSnapshot.askPinned}
                onDismiss={notices.dismissOutcome}
              />
            )}
          </>
        }
        bar={
          <RoadmapPublishingBar
            draftMode={draftMode}
            view={view}
            canEdit={roadmap.canEdit}
            scratchSync={scratchSync}
            discardButtonRef={discardButtonRef}
            saveButtonRef={saveButtonRef}
            moreButtonRef={moreButtonRef}
            confirmation={confirmation}
            discard={discard}
          />
        }
      />
      <RoadmapPublishingDialogs
        roadmap={roadmap}
        items={items}
        pageItems={pageItems}
        heading={heading}
        saveButtonRef={saveButtonRef}
        publishedState={publishedState}
        publishSnapshot={publishSnapshot}
        unpublishRoadmap={unpublishRoadmap}
        title={title}
        draftMode={draftMode}
        view={view}
        confirmation={confirmation}
        discard={discard}
        noticeGetters={noticeGetters}
        footFocusTarget={footFocusTarget}
      />
    </>
  )
}
