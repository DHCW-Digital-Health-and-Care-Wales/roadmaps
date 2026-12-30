import { Link, useRouter } from "@tanstack/react-router"
import { InfoIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react"
import { use, useId, useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import {
  Alert,
  AlertAction,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTextBody,
  DialogTitle,
} from "@/components/ui/dialog"
import type { VersionComparison } from "@/domain/roadmap/compare-versions"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import { formatCalendarDate } from "@/i18n"
import { cn } from "@/lib/utils"

import { briefingOf } from "../comparison/briefing"
import { BriefingSummary } from "../comparison/briefing-summary"
import { ContentText } from "../components/content-text"
import { SnapshotSavedLine } from "../components/snapshot-saved-line"
import { formatTimestampDate } from "../format-timestamp-date"
import {
  formatSnapshotTime,
  snapshotTimePrecisions,
} from "../format-snapshot-time"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import { RoadmapScopeContext } from "../roadmap-scope"
import { snapshotBannerFacts } from "../snapshot-banner-facts"
import { PublicationSessionRecheck } from "./publication-session-recheck"
import { useFocusInSight } from "./use-focus-in-sight"
import { useFocusNoticeOnClose } from "./use-focus-notice-on-close"
import { useRecordReturnToSave } from "./use-snapshot-return"
import type { SnapshotPublicationReviewState } from "./use-snapshot-publication-review"

export interface PublishVersionDialogProps {
  roadmapId: string
  /** The reviewed pair, where the draft is published from its review. */
  review?: {
    readonly baseline: RoadmapSnapshotDetail
    readonly comparison: VersionComparison
  }
  snapshot: RoadmapSnapshotDetail
  state: SnapshotPublicationReviewState
  notice: () => HTMLElement | null
  returnTo: () => HTMLElement | null
}

/**
 * Exact-version publication confirmation dialog (`2B2`/`2B4`/`2A5`/`3W1`/`3W4`/`3R3`,
 * `STY-218` S3, S4, S7, S8, D3–D8):
 *
 * - Confirms chosen snapshot's local save time, author, public item count and full
 *   wrapped save note in its original language.
 * - Names the replaced version (fetched by ID when off-page, with graceful fallback),
 *   states public-site update timing plainly, states that the shared draft stays
 *   unchanged when reverting to an earlier version, and corrects stale "latest" wording
 *   without ever retargeting `snapshotId`.
 * - Warns on zero public items alongside any private-edits warning (`D4`), offering
 *   **Return to draft to save** / **Return to draft to retry** with no publish intent
 *   focusing the draft's split button (`D8`), or `S8` **Retry** while still permitting
 *   publication of this saved version.
 * - For a reviewed pair, starts with the briefing's summary and named removals
 *   (`STY-304`) and closes on a changed baseline so the page can offer fresh review.
 *   On an individual save, handles co-lead conflicts in place.
 * - Both recheck an expired session without auto-submitting (`3R3`).
 * - Scrolls its body between the header and footer on a wider screen, and as one piece on
 *   a phone.
 * - Starts keyboard focus on **Cancel**, or on the heading where a summary of changes makes
 *   it too long to show **Cancel** (`STY-304` D3), and restores focus to the trigger (or
 *   banner fallback if the trigger unmounted) on dismissal.
 */
export function PublishVersionDialog({
  roadmapId,
  review,
  snapshot,
  state,
  notice,
  returnTo,
}: PublishVersionDialogProps) {
  const { t } = useTranslation()
  const router = useRouter()
  const links = useWorkspaceLinks()
  const tenantSlug = use(RoadmapScopeContext)
  const recordReturnToSave = useRecordReturnToSave(tenantSlug, roadmapId)
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const focus = useFocusInSight(titleRef, cancelRef)
  const outcome = useFocusNoticeOnClose(state.open, notice)

  const {
    open,
    pending,
    publicItemCount,
    expectedPublishedSnapshotId,
    expectedPublishedAt,
    effectiveIsLatestDraft,
    staleLatestWording,
    replacedSnapshot,
    latestDraftMetadata,
    privateEdits,
    conflict,
    expired,
    recheck,
    hasActiveWriteHold,
  } = state

  const baseline = review?.baseline
  // Without a change to name there is nothing to summarise, as in the briefing.
  const summarised =
    review !== undefined && review.comparison.changes.length > 0
  const precision = baseline && snapshotTimePrecisions([snapshot, baseline])
  const savedTime = formatSnapshotTime(
    snapshot.createdAt,
    t,
    precision?.get(snapshot.id),
  )
  const isFirstPublish = expectedPublishedSnapshotId === null
  const isAlreadyPublished = conflict?.kind === "already-published"

  const replacedTime =
    replacedSnapshot.status === "loaded"
      ? formatSnapshotTime(
          replacedSnapshot.metadata.createdAt,
          t,
          precision?.get(replacedSnapshot.metadata.id),
        )
      : undefined
  const replacedPublishedDate = formatTimestampDate(expectedPublishedAt, t)
  const latestDraftTime = formatSnapshotTime(latestDraftMetadata?.createdAt, t)

  const question = (() => {
    if (baseline) return t("roadmaps.review.question")
    if (!effectiveIsLatestDraft)
      return t("roadmaps.publishVersion.title.earlier")
    if (!isFirstPublish) return t("roadmaps.publishVersion.title.latest")
    return (
      <Trans
        i18nKey="roadmaps.publishVersion.title.first"
        components={{ title: <ContentText value={snapshot.roadmap.title} /> }}
      />
    )
  })()

  const replacesText = (() => {
    if (isFirstPublish) return t("roadmaps.publishVersion.replaces.first")
    if (replacedSnapshot.status === "loading") {
      return t("roadmaps.publication.checkingCurrent")
    }
    if (replacedTime !== undefined) {
      return t("roadmaps.publishVersion.replaces.dated", { date: replacedTime })
    }
    if (replacedPublishedDate !== undefined) {
      return t("roadmaps.publishVersion.replaces.publishedOn", {
        date: replacedPublishedDate,
      })
    }
    return t("roadmaps.publishVersion.replaces.fallback")
  })()

  const returnToDraft = () => {
    // `D8`: carry no publish intent — return straight to the draft's split button.
    recordReturnToSave()
    state.cancel()
    void router.navigate(links.roadmap(roadmapId))
  }

  const privateEditsAlert = (() => {
    if (isAlreadyPublished) return null
    if (
      privateEdits.kind !== "local-synced" &&
      privateEdits.kind !== "server-present" &&
      privateEdits.kind !== "local-unsynced"
    ) {
      return null
    }
    const title =
      privateEdits.kind === "local-synced"
        ? t("roadmaps.publishVersion.privateEdits.syncedTitle", {
            count: privateEdits.count,
          })
        : privateEdits.kind === "server-present"
          ? t("roadmaps.publishVersion.privateEdits.syncedTitleServer")
          : t("roadmaps.publishVersion.privateEdits.unsyncedTitle", {
              count: privateEdits.count,
            })
    const body =
      privateEdits.kind === "local-unsynced"
        ? t("roadmaps.publishVersion.privateEdits.unsyncedBody")
        : t("roadmaps.publishVersion.privateEdits.syncedBody")
    const actionLabel =
      privateEdits.kind === "local-unsynced"
        ? t("roadmaps.publishVersion.privateEdits.returnToDraftRetry")
        : t("roadmaps.publishVersion.privateEdits.returnToDraftSave")
    return { title, body, actionLabel }
  })()

  const onOpenChange = (next: boolean) => {
    if (!next) state.cancel()
  }

  // A status refresh may have removed the exact button that opened this dialog.
  const restoreFocus = () => {
    const { trigger } = state
    return outcome.finalFocus(trigger?.isConnected ? trigger : returnTo())
  }

  return (
    <Dialog
      open={open}
      disablePointerDismissal
      onOpenChange={onOpenChange}
      onOpenChangeComplete={outcome.onOpenChangeComplete}
    >
      <DialogContent
        closeLabel={t("common.close")}
        closeDisabled={pending}
        ref={summarised ? focus.watch : undefined}
        initialFocus={summarised ? focus.initialFocus : cancelRef}
        finalFocus={restoreFocus}
      >
        <DialogHeader>
          <DialogTitle ref={titleRef} id={titleId} tabIndex={-1}>
            {question}
          </DialogTitle>
        </DialogHeader>

        {/* A stop for the keyboard while it scrolls, since it may hold nothing to focus. */}
        <DialogTextBody ref={bodyRef} aria-labelledby={titleId}>
          {/* First, since a long save note would push it off a small screen (`STY-304` S2). */}
          {summarised && <ChangesToPublish comparison={review.comparison} />}

          <ChosenSave
            snapshot={snapshot}
            baseline={baseline}
            savedTime={savedTime}
            publicItemCount={publicItemCount}
          />

          {!isAlreadyPublished && (
            <div className="flex flex-col gap-2 text-body text-foreground">
              <p>{replacesText}</p>
              {!effectiveIsLatestDraft && (
                <p>
                  {latestDraftTime !== undefined
                    ? t("roadmaps.publishVersion.unchangedDraft.dated", {
                        date: latestDraftTime,
                      })
                    : t("roadmaps.publishVersion.unchangedDraft.plain")}
                </p>
              )}
              {staleLatestWording && (
                <p className="text-body-xs text-muted-foreground">
                  {t("roadmaps.publishVersion.newerDraftFound")}
                </p>
              )}
            </div>
          )}

          {conflict?.kind === "replaced" && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertContent>
                <AlertTitle>
                  {t("roadmaps.publishVersion.conflict.replacedTitle")}
                </AlertTitle>
                <AlertDescription>
                  <p>
                    {replacedTime !== undefined
                      ? t(
                          "roadmaps.publishVersion.conflict.replacedBodyDated",
                          { date: replacedTime },
                        )
                      : t(
                          "roadmaps.publishVersion.conflict.replacedBodyFallback",
                        )}
                  </p>
                  {"snapshot" in links && (
                    <div className="mt-2">
                      <Link
                        {...links.snapshot(
                          roadmapId,
                          conflict.publishedSnapshotId,
                        )}
                        onClick={() => {
                          state.cancel()
                        }}
                        className={cn(actionLinkClasses, "text-body-xs")}
                      >
                        {t("roadmaps.draftStatus.viewPublished")}
                      </Link>
                    </div>
                  )}
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {conflict?.kind === "unpublished" && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertContent>
                <AlertTitle>
                  {t("roadmaps.publishVersion.conflict.unpublishedTitle")}
                </AlertTitle>
                <AlertDescription>
                  {t("roadmaps.publishVersion.conflict.unpublishedBody")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {isAlreadyPublished && (
            <Alert role="status" variant="info">
              <InfoIcon aria-hidden="true" />
              <AlertContent>
                <AlertTitle>
                  {t("roadmaps.publishVersion.conflict.alreadyPublishedTitle")}
                </AlertTitle>
                <AlertDescription>
                  {t("roadmaps.publishVersion.conflict.alreadyPublishedBody")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {!isAlreadyPublished && publicItemCount === 0 && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertContent>
                <AlertTitle>
                  {t("roadmaps.publishVersion.noItems.title")}
                </AlertTitle>
                <AlertDescription>
                  {t("roadmaps.publishVersion.noItems.description")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {!isAlreadyPublished && privateEdits.kind === "checking" && (
            <p role="status" className="text-body-xs text-muted-foreground">
              {t("roadmaps.publishVersion.privateEdits.checking")}
            </p>
          )}

          {privateEditsAlert !== null && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertContent>
                <AlertTitle>{privateEditsAlert.title}</AlertTitle>
                <AlertDescription>
                  <p>{privateEditsAlert.body}</p>
                  <div className="mt-2.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={pending}
                      focusableWhenDisabled
                      onClick={returnToDraft}
                    >
                      {privateEditsAlert.actionLabel}
                    </Button>
                  </div>
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {!isAlreadyPublished && privateEdits.kind === "check-failed" && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertContent>
                <AlertTitle>
                  {t("roadmaps.publishVersion.privateEdits.checkFailedTitle")}
                </AlertTitle>
                <AlertDescription>
                  {t("roadmaps.publishVersion.privateEdits.checkFailedBody")}
                </AlertDescription>
              </AlertContent>
              <AlertAction>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={
                    pending || hasActiveWriteHold || recheck === "rechecking"
                  }
                  focusableWhenDisabled
                  onClick={state.retryPrivateEditsCheck}
                >
                  <RotateCwIcon aria-hidden="true" />
                  {t("common.retry")}
                </Button>
              </AlertAction>
            </Alert>
          )}

          <PublicationSessionRecheck
            expired={expired}
            recheck={baseline && recheck === "rechecked" ? "idle" : recheck}
            onRetryRecheck={state.retryRecheck}
          />
        </DialogTextBody>

        <DialogFooter>
          {isAlreadyPublished ? (
            <DialogClose ref={cancelRef}>
              {t("roadmaps.publishVersion.confirm.done")}
            </DialogClose>
          ) : (
            <>
              <Button
                disabled={!state.canConfirm}
                focusableWhenDisabled
                aria-busy={pending}
                onClick={() => {
                  outcome.confirmed()
                  state.confirm()
                }}
              >
                {baseline
                  ? t("roadmaps.review.confirm")
                  : effectiveIsLatestDraft
                    ? t("roadmaps.publishVersion.confirm.latest")
                    : t("roadmaps.publishVersion.confirm.earlier")}
              </Button>
              <DialogClose ref={cancelRef} disabled={pending}>
                {t("common.cancel")}
              </DialogClose>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The briefing's count of changes and named removals, repeated (`STY-304` S1). */
function ChangesToPublish({ comparison }: { comparison: VersionComparison }) {
  const { t } = useTranslation()
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-1.5 text-body text-foreground"
    >
      <h3 id={headingId} className="font-bold text-snapshot-frame">
        {t("roadmaps.review.changesToPublish")}
      </h3>
      <BriefingSummary briefing={briefingOf(comparison)} showRemovals />
    </section>
  )
}

function ChosenSave({
  snapshot,
  baseline,
  savedTime,
  publicItemCount,
}: {
  snapshot: RoadmapSnapshotDetail
  baseline: RoadmapSnapshotDetail | undefined
  savedTime: string | undefined
  publicItemCount: number
}) {
  const { t } = useTranslation()
  const { author, note } = snapshotBannerFacts(snapshot, t)
  const updated = snapshot.roadmap.lastUpdated
  return (
    <div
      data-slot="publish-version-summary"
      className="flex flex-col gap-1.5 rounded-md border border-border bg-muted p-3.5 text-body-xs"
    >
      <p className="text-body font-bold text-foreground">
        <ContentText value={snapshot.roadmap.title} />
      </p>
      <SnapshotSavedLine
        createdAt={snapshot.createdAt}
        savedTime={savedTime}
        author={author}
        className="text-foreground"
      />
      {note !== null && (
        <p className="wrap-anywhere whitespace-pre-line text-foreground">
          {note}
        </p>
      )}
      <p className="text-muted-foreground">
        {t("roadmaps.publishVersion.publicItems", {
          count: publicItemCount,
        })}
      </p>
      {baseline && updated !== baseline.roadmap.lastUpdated && (
        <p>
          {updated
            ? t("roadmaps.review.updated", {
                date: formatCalendarDate(updated, t) ?? updated,
              })
            : t("roadmaps.review.noDate")}
        </p>
      )}
    </div>
  )
}
