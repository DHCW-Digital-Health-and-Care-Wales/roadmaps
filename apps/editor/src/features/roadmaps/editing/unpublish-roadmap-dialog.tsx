import { TriangleAlertIcon } from "lucide-react"
import { useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { LocalisedText } from "@/domain/roadmap/localised-text"

import { ContentText } from "../components/content-text"
import { SnapshotSavedLine } from "../components/snapshot-saved-line"
import { formatPublishedDate } from "../format-published-date"
import { formatSnapshotAuthor } from "../format-snapshot-author"
import { formatSnapshotTime } from "../format-snapshot-time"
import { PublicationSessionRecheck } from "./publication-session-recheck"
import { useFocusNoticeOnClose } from "./use-focus-notice-on-close"
import type { UnpublishRoadmapState } from "./use-unpublish-roadmap"

export interface UnpublishRoadmapDialogProps {
  state: UnpublishRoadmapState
  title: LocalisedText
  notice: () => HTMLElement | null
  returnTo: () => HTMLElement | null
}

/**
 * API-mode `More -> Unpublish roadmap` confirmation dialog (`2B5`, `STY-218` S3, S7,
 * D5, D7): shows the currently published version when known, warns explicitly that
 * unpublishing removes whichever version is published when your request arrives (even
 * one a co-lead just substituted), confirms all saved versions and the shared draft stay
 * in the editor without falling back to an older version, focuses **Cancel** on open,
 * and restores focus to **More** (or fallback if detached) on dismissal.
 */
export function UnpublishRoadmapDialog({
  state,
  title,
  notice,
  returnTo,
}: UnpublishRoadmapDialogProps) {
  const { t } = useTranslation()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const outcome = useFocusNoticeOnClose(state.open, notice)

  const {
    open,
    pending,
    target,
    publishedSnapshot,
    privateEditCount,
    hasServerPrivateEdits,
    expired,
    recheck,
  } = state

  const savedMeta =
    publishedSnapshot.status === "loaded" ? publishedSnapshot.metadata : null
  const savedTime = formatSnapshotTime(savedMeta?.createdAt, t)
  const author =
    savedMeta !== null ? formatSnapshotAuthor(savedMeta.author, t) : null
  const publishedDate = formatPublishedDate(
    target?.draftStatus?.publication?.publishedAt,
    t,
  )

  const confirmDisabled =
    pending || expired || recheck === "rechecking" || recheck === "failed"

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
        finalFocus={() =>
          outcome.finalFocus(
            state.trigger?.isConnected ? state.trigger : returnTo(),
          )
        }
      >
        <DialogHeader>
          <DialogTitle>
            <Trans
              i18nKey="roadmaps.publishRoadmap.confirm.title.unpublish"
              components={{ title: <ContentText value={title} /> }}
            />
          </DialogTitle>
          <DialogDescription>
            {t("roadmaps.unpublishRoadmap.keepsVersions")}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-1 rounded-md border border-border bg-muted p-3.5 text-body-xs">
            <p className="font-bold text-foreground">
              {t("roadmaps.unpublishRoadmap.currentlyPublished")}
            </p>
            {publishedSnapshot.status === "loading" ? (
              <p className="text-muted-foreground">
                {t("roadmaps.publication.checkingCurrent")}
              </p>
            ) : savedMeta !== null && author !== null ? (
              <SnapshotSavedLine
                createdAt={savedMeta.createdAt}
                savedTime={savedTime}
                author={author}
                className="text-foreground"
              />
            ) : publishedDate !== undefined ? (
              <p className="text-foreground">
                {t("roadmaps.unpublishRoadmap.publishedOn", {
                  date: publishedDate,
                })}
              </p>
            ) : null}
          </div>

          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden="true" />
            <AlertContent>
              <AlertDescription>
                <p>{t("roadmaps.unpublishRoadmap.raceWarning")}</p>
              </AlertDescription>
            </AlertContent>
          </Alert>

          {(privateEditCount > 0 || hasServerPrivateEdits) && (
            <p className="text-body-xs text-muted-foreground">
              {privateEditCount > 0
                ? t("roadmaps.unpublishRoadmap.keepsPrivateEdits", {
                    count: privateEditCount,
                  })
                : t("roadmaps.unpublishRoadmap.keepsPrivateEditsServer")}
            </p>
          )}

          <PublicationSessionRecheck
            expired={expired}
            recheck={recheck}
            onRetryRecheck={state.retryRecheck}
          />
        </DialogBody>
        <DialogFooter>
          <Button
            disabled={confirmDisabled}
            focusableWhenDisabled
            aria-busy={pending}
            onClick={() => {
              outcome.confirmed()
              state.confirm()
            }}
          >
            {t("roadmaps.publishRoadmap.action.unpublish")}
          </Button>
          <DialogClose ref={cancelRef} disabled={pending}>
            {t("common.cancel")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
