import { type RefObject, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  PinnedFoot,
  type PinnedFootTone,
} from "@/components/layout/pinned-foot"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type Conflict,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { useSessionAction } from "@/features/auth/session-action"
import { localToday } from "@/lib/local-today"

import { ConflictReviewDialog } from "./conflict-review-dialog"
import { keepMine, openConflicts, takeTheirs } from "./conflicts"
import { DiscardDialog, type DiscardDialogVariant } from "./discard-dialog"
import type { PageItem } from "./page-items"
import { PendingBar } from "./pending-bar"
import { countChanges } from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import { discardable, publishAction } from "./pending-changes-store"
import { PublishDialog } from "./publish-dialog"
import { PublishOutcomeNotice } from "./publish-outcome-notice"
import { PublishedStateDialog } from "./published-state-dialog"
import { PublishedStateNotice } from "./published-state-notice"
import { RefusalNotice } from "./refusal-notice"
import { ScratchSyncNotice } from "./scratch-sync-notice"
import type { ScratchSyncPhase } from "./scratch-sync-policy"
import { usePublish } from "./use-publish"
import type { PublishedState } from "./use-published-state"
import type { RoadmapScratchSync } from "./use-roadmap-scratch-sync"

export interface RoadmapPublishingProps {
  /** The roadmap as last read. */
  roadmap: Roadmap
  /** The page's items (`usePageItems`), which the review draws an order's items from. */
  pageItems: readonly PageItem[]
  /** The roadmap's heading, where focus goes once a review leaves nothing to publish. */
  heading: RefObject<HTMLElement | null>
  publishedState: PublishedState
  /** API-mode private-edit sync state and actions; its controller is `null` in Sheets mode. */
  scratchSync: RoadmapScratchSync
  /** The title as shown, including pending edits. */
  title: LocalisedText
}

function footToneOf(phase: ScratchSyncPhase | null): PinnedFootTone {
  switch (phase) {
    case "load-failed":
    case "sync-failed":
    case "sync-invalid":
    case "unreadable":
    case "not-found":
      return "destructive"
    case "stale-conflict":
    case "forbidden":
      return "warning"
    default:
      return "info"
  }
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
  pageItems,
  heading,
  publishedState,
  scratchSync,
  title,
}: RoadmapPublishingProps) {
  const { t } = useTranslation()
  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()
  const publish = usePublish(roadmap)
  const { controller, snapshot: scratchSnapshot } = scratchSync

  const [confirming, setConfirming] = useState(false)
  // What the dialog listed when it was confirmed: set then, dropped when it is next asked.
  const [confirmed, setConfirmed] = useState<RoadmapChanges | null>(null)
  const [markUpdated, setMarkUpdated] = useState(false)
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
  // "Publish changes" in the review: the publish dialog opens once the review has gone.
  const publishAfterReviewRef = useRef(false)
  const outcomeNoticeRef = useRef<HTMLDivElement>(null)
  const publishedStateNoticeRef = useRef<HTMLDivElement>(null)
  const scratchNoticeRef = useRef<HTMLDivElement>(null)
  const discardButtonRef = useRef<HTMLButtonElement>(null)
  const publishButtonRef = useRef<HTMLButtonElement>(null)
  const discardFocusRef = useRef<(() => HTMLElement | null) | null>(null)
  const prevScratchPhaseRef = useRef<ScratchSyncPhase | null>(
    scratchSnapshot?.phase ?? null,
  )
  const wasLoadingLatestRef = useRef(false)

  const changes = snapshot.changes.get(roadmap.id)
  const count = countChanges(changes)
  const publishing = snapshot.publishing.has(roadmap.id)
  const outcome = snapshot.notices.get(roadmap.id)
  const action = publishAction(roadmap)
  const canDiscard = discardable(snapshot, roadmap.id)
  // The store keeps a refusal only while it has something to say.
  const refused = outcome?.kind === "refused" ? outcome : null
  const open = refused ? openConflicts(refused.conflicts, changes) : []
  const deciding = open.length > 0

  const scratchPhase = scratchSnapshot?.phase ?? null
  const scratchHoldsPublish =
    scratchSnapshot !== null &&
    (scratchSnapshot.editingHeld ||
      (scratchSnapshot.phase === "idle" && roadmap.canEdit) ||
      scratchSnapshot.phase === "sync-failed" ||
      scratchSnapshot.phase === "sync-invalid" ||
      scratchSnapshot.phase === "discarding" ||
      scratchSnapshot.phase === "forbidden" ||
      scratchSnapshot.phase === "not-found")
  const scratchHoldsDiscard =
    scratchSnapshot !== null &&
    (scratchSnapshot.editingHeld ||
      scratchSnapshot.phase === "saving" ||
      scratchSnapshot.phase === "discarding")

  // Reset dismissed state when leaving `forbidden` so a future access loss always shows 1A4.
  if (forbiddenDismissed && scratchPhase !== "forbidden") {
    setForbiddenDismissed(false)
  }

  // A read can remove the last edit or the right to publish it (DEF-010, STY-181).
  // A confirmed dialog stays mounted until its outcome can take focus.
  if (confirming && !confirmed && (count === 0 || !roadmap.canEdit)) {
    setConfirming(false)
  }
  if (reviewing && !roadmap.canEdit) setReviewing(false)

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

  // A confirmation is for the page it was given on (the copywriter's page notice).
  useEffect(
    () => () => {
      if (store.getSnapshot().notices.get(roadmap.id)?.kind === "published") {
        store.clearNotice(roadmap.id)
      }
    },
    [store, roadmap.id],
  )

  const decide = (resolve: typeof keepMine) => (conflict: Conflict) => {
    store.update(roadmap.id, (pending) => resolve(pending, conflict))
  }

  const confirm = () => {
    if (!roadmap.canEdit || scratchHoldsPublish) return
    setConfirmed(changes ?? NO_CHANGES)
    void publish(markUpdated ? localToday() : undefined).finally(() => {
      setConfirming(false)
    })
  }

  const ask = useSessionAction(() => {
    if (!roadmap.canEdit || scratchHoldsPublish) return
    setMarkUpdated(false)
    setConfirmed(null)
    setConfirming(true)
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
    try {
      const result =
        mode === "unreadable"
          ? await controller.discardUnreadable()
          : await controller.discard()

      switch (result.status) {
        case "discarded":
          if (mode === "tab-only" || !roadmap.canEdit) {
            store.clearNotice(roadmap.id)
            publishedState.dismissNotice()
            setForbiddenDismissed(true)
            announce(t("roadmaps.privateEdits.announcements.discardedTabOnly"))
          } else {
            announce(t("roadmaps.privateEdits.announcements.discarded"))
          }
          discardFocusRef.current = () => heading.current
          break
        case "already-saved":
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
    } catch {
      discardFocusRef.current = () =>
        scratchNoticeRef.current ?? footFocusTarget()
    } finally {
      setDiscardBusy(false)
      setDiscardMode(null)
    }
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

  return (
    <>
      {controller !== null && (
        <p role="status" aria-atomic="true" className="sr-only">
          <span key={announcement?.serial}>{announcement?.text}</span>
        </p>
      )}
      <PinnedFoot
        tone={footToneOf(scratchPhase)}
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
            {publishedState.notice && (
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
                key={`${outcome.kind}-${String(publishing)}`}
                ref={outcomeNoticeRef}
                notice={outcome}
                onDismiss={dismissOutcome}
              />
            )}
          </>
        }
        bar={
          (count > 0 || publishing) && (
            <PendingBar
              action={action}
              count={count}
              discardButton={discardButtonRef}
              publishButton={publishButtonRef}
              publishHeld={publishing || deciding || scratchHoldsPublish}
              publishing={publishing}
              discardHeld={!canDiscard || scratchHoldsDiscard}
              privateEdits={
                controller !== null && scratchSnapshot !== null
                  ? {
                      phase: scratchSnapshot.phase,
                      updatedAt: scratchSnapshot.updatedAt,
                      version: scratchSnapshot.version,
                    }
                  : null
              }
              onPublish={roadmap.canEdit ? ask : null}
              onDiscard={openOrdinaryDiscard}
            />
          )
        }
      />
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
      <PublishDialog
        open={confirming}
        action={action}
        changes={confirmed ?? changes ?? NO_CHANGES}
        publishing={publishing}
        markUpdated={markUpdated}
        onMarkUpdatedChange={setMarkUpdated}
        notice={() => outcomeNoticeRef.current ?? scratchNoticeRef.current}
        returnTo={() => publishButtonRef.current ?? footFocusTarget()}
        onConfirm={confirm}
        onCancel={() => {
          setConfirming(false)
        }}
      />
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
