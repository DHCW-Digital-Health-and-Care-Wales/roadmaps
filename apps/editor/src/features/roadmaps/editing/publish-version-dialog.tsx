import { Link, useRouter } from "@tanstack/react-router"
import { InfoIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react"
import { useRef } from "react"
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
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import { formatPublishedDate } from "../format-published-date"
import { formatSnapshotTime } from "../format-snapshot-time"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import { snapshotBannerFacts } from "../snapshot-banner-facts"
import { PublicationExpiredAlert } from "./publication-expired-alert"
import { useFocusNoticeOnClose } from "./use-focus-notice-on-close"
import type { SnapshotPublicationReviewState } from "./use-snapshot-publication-review"

export interface PublishVersionDialogProps {
  roadmapId: string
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
 *   (`D8`), or `S8` **Retry** while still permitting publication of this saved version.
 * - Handles co-lead `409` conflict refresh in-place (`3W1`/`3W4`/already-published) and
 *   `3R3` expired-session recheck without auto-submitting.
 * - Scrolls its body cleanly with pinned header/footer on desktop and 375 px phone,
 *   starts keyboard focus on **Cancel**, and restores trigger focus on cancellation.
 */
export function PublishVersionDialog({
  roadmapId,
  snapshot,
  state,
  notice,
  returnTo,
}: PublishVersionDialogProps) {
  const { t } = useTranslation()
  const router = useRouter()
  const links = useWorkspaceLinks()
  const cancelRef = useRef<HTMLButtonElement>(null)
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

  const { savedTime, author, note } = snapshotBannerFacts(snapshot, t)
  const isFirstPublish = expectedPublishedSnapshotId === null
  const isAlreadyPublished = conflict?.kind === "already-published"

  const replacedTime =
    replacedSnapshot.status === "loaded"
      ? formatSnapshotTime(replacedSnapshot.metadata.createdAt, t)
      : undefined
  const replacedPublishedDate = formatPublishedDate(expectedPublishedAt, t)
  const latestDraftTime = formatSnapshotTime(latestDraftMetadata?.createdAt, t)

  const replacesText = (() => {
    if (isFirstPublish) return t("roadmaps.publishVersion.replaces.first")
    if (replacedSnapshot.status === "loading") {
      return t("roadmaps.publishVersion.replaces.checking")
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

  const confirmDisabled =
    pending ||
    expired ||
    recheck === "rechecking" ||
    recheck === "failed" ||
    privateEdits.kind === "checking" ||
    hasActiveWriteHold

  const returnToDraft = () => {
    state.cancel()
    void router.navigate(links.roadmap(roadmapId))
  }

  return (
    <Dialog
      open={open}
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next) state.cancel()
      }}
      onOpenChangeComplete={outcome.onOpenChangeComplete}
    >
      <DialogContent
        closeLabel={t("common.close")}
        closeDisabled={pending}
        initialFocus={cancelRef}
        finalFocus={() => outcome.finalFocus(state.trigger ?? returnTo())}
      >
        <DialogHeader>
          <DialogTitle>
            {!effectiveIsLatestDraft ? (
              t("roadmaps.publishVersion.title.earlier")
            ) : isFirstPublish ? (
              <Trans
                i18nKey="roadmaps.publishVersion.title.first"
                components={{
                  title: <ContentText value={snapshot.roadmap.title} />,
                }}
              />
            ) : (
              t("roadmaps.publishVersion.title.latest")
            )}
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div
            data-slot="publish-version-summary"
            className="flex flex-col gap-1.5 rounded-md border border-border bg-muted p-3.5 text-body-xs"
          >
            <p className="text-body font-bold text-foreground">
              <ContentText value={snapshot.roadmap.title} />
            </p>
            <p className="text-foreground">
              {savedTime !== undefined ? (
                <Trans
                  i18nKey="roadmaps.publishVersion.savedOnBy"
                  values={{ author }}
                  components={{
                    time: (
                      <time
                        dateTime={snapshot.createdAt}
                        className="font-mono font-bold tabular-nums"
                      >
                        {savedTime}
                      </time>
                    ),
                  }}
                />
              ) : (
                t("roadmaps.publishVersion.savedByOnly", { author })
              )}
            </p>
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
          </div>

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
            </div>
          )}

          {staleLatestWording && !isAlreadyPublished && (
            <Alert role="status" variant="info">
              <InfoIcon aria-hidden="true" />
              <AlertContent>
                <AlertDescription>
                  {t("roadmaps.publishVersion.newerDraftFound")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {conflict?.kind === "already-published" && (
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
                        className={cn(
                          actionLinkClasses,
                          "text-link hover:text-link-hover",
                        )}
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

          {!isAlreadyPublished &&
            (privateEdits.kind === "local-synced" ||
              privateEdits.kind === "server-present") && (
              <Alert variant="warning">
                <TriangleAlertIcon aria-hidden="true" />
                <AlertContent>
                  <AlertTitle>
                    {privateEdits.kind === "local-synced"
                      ? t("roadmaps.publishVersion.privateEdits.syncedTitle", {
                          count: privateEdits.count,
                        })
                      : t(
                          "roadmaps.publishVersion.privateEdits.syncedTitleServer",
                        )}
                  </AlertTitle>
                  <AlertDescription>
                    <p>
                      {t("roadmaps.publishVersion.privateEdits.syncedBody")}
                    </p>
                    <div className="mt-2.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={pending}
                        onClick={returnToDraft}
                      >
                        {t(
                          "roadmaps.publishVersion.privateEdits.returnToDraftSave",
                        )}
                      </Button>
                    </div>
                  </AlertDescription>
                </AlertContent>
              </Alert>
            )}

          {!isAlreadyPublished && privateEdits.kind === "local-unsynced" && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertContent>
                <AlertTitle>
                  {t("roadmaps.publishVersion.privateEdits.unsyncedTitle", {
                    count: privateEdits.count,
                  })}
                </AlertTitle>
                <AlertDescription>
                  <p>
                    {t("roadmaps.publishVersion.privateEdits.unsyncedBody")}
                  </p>
                  <div className="mt-2.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={pending}
                      onClick={returnToDraft}
                    >
                      {t(
                        "roadmaps.publishVersion.privateEdits.returnToDraftRetry",
                      )}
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
                  <p>
                    {t("roadmaps.publishVersion.privateEdits.checkFailedBody")}
                  </p>
                  <div className="mt-2.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={pending}
                      onClick={state.retryPrivateEditsCheck}
                    >
                      <RotateCwIcon
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                      {t("common.retry")}
                    </Button>
                  </div>
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {expired && (
            <PublicationExpiredAlert onConnected={state.retryRecheck} />
          )}

          {!expired && recheck === "rechecking" && (
            <Alert role="status" variant="info">
              <InfoIcon aria-hidden="true" />
              <AlertContent>
                <AlertDescription>
                  {t("roadmaps.publishVersion.expired.rechecking")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {!expired && recheck === "rechecked" && (
            <Alert role="status" variant="info">
              <InfoIcon aria-hidden="true" />
              <AlertContent>
                <AlertDescription>
                  {t("roadmaps.publishVersion.expired.rechecked")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}

          {!expired && recheck === "failed" && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertContent>
                <AlertDescription>
                  {t("roadmaps.publishVersion.expired.recheckFailed")}
                </AlertDescription>
              </AlertContent>
              <AlertAction>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={state.retryRecheck}
                >
                  {t("common.retry")}
                </Button>
              </AlertAction>
            </Alert>
          )}
        </DialogBody>
        <DialogFooter>
          {isAlreadyPublished ? (
            <DialogClose ref={cancelRef}>
              {t("roadmaps.publishVersion.confirm.done")}
            </DialogClose>
          ) : (
            <>
              <Button
                disabled={confirmDisabled}
                focusableWhenDisabled
                aria-busy={pending}
                onClick={() => {
                  outcome.confirmed()
                  state.confirm()
                }}
              >
                {effectiveIsLatestDraft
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
