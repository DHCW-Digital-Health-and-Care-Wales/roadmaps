import { type RefObject, useEffect, useRef, useState } from "react"

import { PinnedFoot } from "@/components/layout/pinned-foot"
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
import { DiscardDialog } from "./discard-dialog"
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
import { usePublish } from "./use-publish"
import type { PublishedState } from "./use-published-state"

export interface RoadmapPublishingProps {
  /** The roadmap as last read. */
  roadmap: Roadmap
  /** The page's items (`usePageItems`), which the review draws an order's items from. */
  pageItems: readonly PageItem[]
  /** The roadmap's heading, where focus goes once a review leaves nothing to publish. */
  heading: RefObject<HTMLElement | null>
  publishedState: PublishedState
  /** The title as shown, including pending edits. */
  title: LocalisedText
}

/**
 * Renders the dialog for publishing or unpublishing the roadmap and shows the
 * outcome at the foot of its page (`PinnedFoot`, STY-052). The foot also shows
 * the last save or publish of changes, the pending count, Discard and, while
 * editable, Publish or Save (STY-025, STY-181).
 * Publishing changes asks first, listing what changes and offering to mark the
 * roadmap as updated today (STY-036 S6). It is unavailable, though
 * focusable, while a publish is under way and until every field and order someone else
 * changed is decided in the review (STY-026, STY-050), which opens in a dialog (STY-052
 * D12). After the session has expired it asks to reconnect first, then carries on
 * (STY-057).
 */
export function RoadmapPublishing({
  roadmap,
  pageItems,
  heading,
  publishedState,
  title,
}: RoadmapPublishingProps) {
  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()
  const publish = usePublish(roadmap)
  const [confirming, setConfirming] = useState(false)
  // What the dialog listed when it was confirmed: set then, dropped when it is next asked.
  const [confirmed, setConfirmed] = useState<RoadmapChanges | null>(null)
  const [markUpdated, setMarkUpdated] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  // Open until closed, though deciding the last field drops the refusal it reviews.
  const [reviewing, setReviewing] = useState(false)
  // "Publish changes" in the review: the publish dialog opens once the review has gone.
  const publishAfterReviewRef = useRef(false)
  const outcomeNoticeRef = useRef<HTMLDivElement>(null)
  const publishedStateNoticeRef = useRef<HTMLDivElement>(null)
  const discardButtonRef = useRef<HTMLButtonElement>(null)
  const publishButtonRef = useRef<HTMLButtonElement>(null)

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

  // A read can remove the last edit or the right to publish it (DEF-010, STY-181).
  // A confirmed dialog stays mounted until its outcome can take focus.
  if (confirming && !confirmed && (count === 0 || !roadmap.canEdit)) {
    setConfirming(false)
  }
  if (reviewing && !roadmap.canEdit) setReviewing(false)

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
    if (!roadmap.canEdit) return
    setConfirmed(changes ?? NO_CHANGES)
    void publish(markUpdated ? localToday() : undefined).finally(() => {
      setConfirming(false)
    })
  }

  const ask = useSessionAction(() => {
    if (!roadmap.canEdit) return
    setMarkUpdated(false)
    setConfirmed(null)
    setConfirming(true)
  })

  return (
    <>
      <PinnedFoot
        notices={
          <>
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
                  roadmap.canEdit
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
              publishHeld={publishing || deciding}
              publishing={publishing}
              discardHeld={!canDiscard}
              onPublish={roadmap.canEdit ? ask : null}
              onDiscard={() => {
                setDiscarding(true)
              }}
            />
          )
        }
      />
      <PublishedStateDialog
        state={publishedState}
        title={title}
        // Its own notice, or the refusal of the changes it sent (D21).
        notice={() =>
          publishedStateNoticeRef.current ?? outcomeNoticeRef.current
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
        notice={() => outcomeNoticeRef.current}
        returnTo={() => publishButtonRef.current ?? footFocusTarget()}
        onConfirm={confirm}
        onCancel={() => {
          setConfirming(false)
        }}
      />
      <DiscardDialog
        open={discarding}
        finalFocus={() => footFocusTarget() ?? true}
        onDiscard={() => {
          if (canDiscard) {
            store.discard(roadmap.id)
            if (!roadmap.canEdit) {
              store.clearNotice(roadmap.id)
              publishedState.dismissNotice()
            }
          }
          setDiscarding(false)
        }}
        onCancel={() => {
          setDiscarding(false)
        }}
      />
    </>
  )
}
