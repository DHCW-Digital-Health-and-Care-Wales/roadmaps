import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from "lucide-react"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { Button } from "@/components/ui/button"

import type { ScratchSyncSnapshot } from "./scratch-sync-controller"
import type { ConflictServerState } from "./scratch-sync-policy"

export interface ScratchSyncNoticeProps {
  /** Focus target for recovery alerts after a dialog closes or action fails. */
  ref: RefObject<HTMLDivElement | null>
  snapshot: ScratchSyncSnapshot
  /** Number of pending edits currently shown in the tab. */
  pendingCount: number
  /** Whether the user has dismissed the `1A4` access-loss alert for this access loss. */
  forbiddenDismissed: boolean
  /** Whether `Load latest` (`1A3`) is currently fetching. */
  loadingLatest: boolean
  /** Whether `Refresh` (`1A6`) is currently fetching. */
  refreshing: boolean
  onRetry: (from: HTMLButtonElement) => void
  onLoadLatest: () => void
  onRefresh: () => void
  onDiscardUnreadable: () => void
  onDismissForbidden: () => void
  onDismissOrphans: () => void
}

function conflictDescription(
  state: ConflictServerState | null,
  unsyncedCount: number,
) {
  switch (state) {
    case "newer-scratch":
      return unsyncedCount > 0
        ? ("roadmaps.privateEdits.staleConflict.newerScratch" as const)
        : ("roadmaps.privateEdits.staleConflict.newerScratchNone" as const)
    case "absent":
      return unsyncedCount > 0
        ? ("roadmaps.privateEdits.staleConflict.absent" as const)
        : ("roadmaps.privateEdits.staleConflict.absentNone" as const)
    default:
      return unsyncedCount > 0
        ? ("roadmaps.privateEdits.staleConflict.checkFailed" as const)
        : ("roadmaps.privateEdits.staleConflict.checkFailedNone" as const)
  }
}

/**
 * API-mode private-edit status and recovery notices stacked inside `PinnedFoot`
 * (STY-186, Design `1A`): initial-load failure (`load-failed`), dropped orphan edits
 * (`D8`), sync failure (`1A2`), non-retryable refusal (`sync-invalid`), stale second-tab
 * conflict (`1A3`), mid-edit access loss (`1A4`), unreadable scratch (`1A6`) and retired
 * roadmap (`404`). Never exposes the internal word "scratch".
 */
export function ScratchSyncNotice({
  ref,
  snapshot,
  pendingCount,
  forbiddenDismissed,
  loadingLatest,
  refreshing,
  onRetry,
  onLoadLatest,
  onRefresh,
  onDiscardUnreadable,
  onDismissForbidden,
  onDismissOrphans,
}: ScratchSyncNoticeProps) {
  const { t } = useTranslation()
  const {
    phase,
    unsyncedCount,
    conflictServerState,
    droppedOrphanCount,
    error,
  } = snapshot

  const showOrphans =
    droppedOrphanCount > 0 &&
    phase !== "forbidden" &&
    phase !== "not-found" &&
    phase !== "unreadable"

  return (
    <>
      {showOrphans && (
        <DismissibleNotice
          role="note"
          variant="info"
          Icon={InfoIcon}
          title={t("roadmaps.privateEdits.orphans.title", {
            count: droppedOrphanCount,
          })}
          onDismiss={onDismissOrphans}
        >
          <p>
            {t("roadmaps.privateEdits.orphans.description", {
              count: droppedOrphanCount,
            })}
          </p>
        </DismissibleNotice>
      )}
      {phase === "load-failed" && (
        <DismissibleNotice
          ref={ref}
          tabIndex={-1}
          role="alert"
          variant="destructive"
          Icon={CircleAlertIcon}
          title={t("roadmaps.privateEdits.loadFailed.title")}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={(event) => {
                onRetry(event.currentTarget)
              }}
            >
              {t("roadmaps.privateEdits.loadFailed.retry")}
            </Button>
          }
        >
          <p>{t("roadmaps.privateEdits.loadFailed.description")}</p>
        </DismissibleNotice>
      )}
      {phase === "sync-failed" && (
        <DismissibleNotice
          ref={ref}
          tabIndex={-1}
          role="alert"
          variant="destructive"
          Icon={CircleAlertIcon}
          title={t("roadmaps.privateEdits.syncFailed.title")}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={(event) => {
                onRetry(event.currentTarget)
              }}
            >
              {t("roadmaps.privateEdits.syncFailed.retry")}
            </Button>
          }
        >
          <p>
            {unsyncedCount > 0
              ? t("roadmaps.privateEdits.syncFailed.description", {
                  count: unsyncedCount,
                })
              : t("roadmaps.privateEdits.syncFailed.descriptionFallback")}
          </p>
        </DismissibleNotice>
      )}
      {phase === "sync-invalid" && (
        <DismissibleNotice
          ref={ref}
          tabIndex={-1}
          role="alert"
          variant="destructive"
          Icon={CircleAlertIcon}
          title={t("roadmaps.privateEdits.syncInvalid.title")}
        >
          <p>{t("roadmaps.privateEdits.syncInvalid.description")}</p>
        </DismissibleNotice>
      )}
      {phase === "stale-conflict" && (
        <DismissibleNotice
          ref={ref}
          tabIndex={-1}
          role="alert"
          variant="warning"
          Icon={TriangleAlertIcon}
          title={t("roadmaps.privateEdits.staleConflict.title")}
          action={
            <Button
              size="sm"
              variant="secondary"
              disabled={loadingLatest}
              focusableWhenDisabled
              aria-busy={loadingLatest}
              onClick={onLoadLatest}
            >
              {t("roadmaps.privateEdits.staleConflict.loadLatest")}
            </Button>
          }
        >
          <p>
            {t(conflictDescription(conflictServerState, unsyncedCount), {
              count: unsyncedCount,
            })}
          </p>
        </DismissibleNotice>
      )}
      {phase === "forbidden" && !forbiddenDismissed && (
        <DismissibleNotice
          ref={ref}
          tabIndex={-1}
          role="alert"
          variant="warning"
          Icon={TriangleAlertIcon}
          title={t("roadmaps.privateEdits.forbidden.title")}
          onDismiss={onDismissForbidden}
        >
          <p>
            {t(
              pendingCount > 0
                ? "roadmaps.privateEdits.forbidden.description"
                : "roadmaps.privateEdits.forbidden.descriptionCleared",
            )}
          </p>
        </DismissibleNotice>
      )}
      {phase === "unreadable" && (
        <DismissibleNotice
          ref={ref}
          tabIndex={-1}
          role="alert"
          variant="destructive"
          Icon={CircleAlertIcon}
          title={t("roadmaps.privateEdits.unreadable.title")}
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={onDiscardUnreadable}
              >
                {t("roadmaps.privateEdits.unreadable.discard")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={refreshing}
                focusableWhenDisabled
                aria-busy={refreshing}
                onClick={onRefresh}
              >
                {t("roadmaps.refresh")}
              </Button>
            </div>
          }
        >
          <p>{t("roadmaps.privateEdits.unreadable.description")}</p>
          {error !== null && (
            <p>{t("roadmaps.privateEdits.unreadable.discardFailed")}</p>
          )}
        </DismissibleNotice>
      )}
      {phase === "not-found" && (
        <DismissibleNotice
          ref={ref}
          tabIndex={-1}
          role="alert"
          variant="destructive"
          Icon={CircleAlertIcon}
          title={t("roadmaps.privateEdits.notFound.title")}
        >
          <p>{t("roadmaps.privateEdits.notFound.description")}</p>
        </DismissibleNotice>
      )}
    </>
  )
}
