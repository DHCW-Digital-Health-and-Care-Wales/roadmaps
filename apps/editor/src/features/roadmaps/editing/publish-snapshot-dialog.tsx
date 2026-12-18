import { TriangleAlertIcon } from "lucide-react"
import { useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { useSessionAction } from "@/features/auth/session-action"

import { ContentText } from "../components/content-text"
import { useFocusNoticeOnClose } from "./use-focus-notice-on-close"
import type { PublishSnapshotState } from "./use-publish-snapshot"

export interface PublishSnapshotDialogProps {
  state: PublishSnapshotState
  /** The roadmap's title, as shown in the interface's language. */
  title: LocalisedText
  /** The notice saying what publishing came to, where focus goes once confirmed. */
  notice: () => HTMLElement | null
  /** Where focus returns if the trigger is gone. */
  returnTo: () => HTMLElement | null
  /**
   * Opens `SaveDraftDialog` (`2A1`) without carrying publish intent after closing this
   * dialog, handing through the original trigger so Cancel returns focus there (S6, D8).
   */
  onSaveDraftFirst: (trigger: HTMLElement | null) => void
}

/**
 * Standalone API-mode publication confirmation dialog shared by post-save `2C2`
 * `Publish now…` and unpublished `"Publish roadmap"` (`NotPublishedNotice` and stuck
 * `More`, STY-187 S6, D4, D8–D9, D13): names the roadmap, gives neutral public-site
 * timing, always discloses co-lead changes merged or saved in the shared draft at that
 * version, clarifies it publishes _that saved version_ when cached `latestSnapshotId`
 * moved ahead, warns about zero public items on saved items alone, and warns when
 * private edits are held (keeping `"Publish roadmap"` primary and offering secondary
 * `"Save to shared draft first…"`). Never offers "Mark as updated today" or a note.
 */
export function PublishSnapshotDialog({
  state,
  title,
  notice,
  returnTo,
  onSaveDraftFirst,
}: PublishSnapshotDialogProps) {
  const { t } = useTranslation()
  const { pending, asked } = state
  const outcome = useFocusNoticeOnClose(state.open, notice)
  const handOffToDraftRef = useRef(false)
  const confirm = useSessionAction(() => {
    outcome.confirmed()
    state.confirm()
  })
  const saveDraftFirst = useSessionAction(() => {
    handOffToDraftRef.current = true
    state.cancel()
  })

  const description: string[] = [
    t("roadmaps.publishRoadmap.confirm.note.publishApi"),
    t("roadmaps.publishSnapshot.coLeadDisclosure"),
  ]
  if (asked?.draftMovedAhead) {
    description.push(t("roadmaps.publishSnapshot.draftMovedAhead"))
  }
  if (asked?.noItems) {
    description.push(t("roadmaps.publishRoadmap.confirm.noItems"))
  }

  return (
    <AlertDialog
      open={state.open}
      onOpenChange={(next) => {
        if (!next) state.cancel()
      }}
      onOpenChangeComplete={(next) => {
        outcome.onOpenChangeComplete(next)
        if (next) {
          handOffToDraftRef.current = false
          return
        }
        if (handOffToDraftRef.current) {
          onSaveDraftFirst(state.trigger)
        }
      }}
    >
      <AlertDialogContent
        finalFocus={() =>
          handOffToDraftRef.current ? false : outcome.finalFocus(returnTo())
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans
              i18nKey="roadmaps.publishRoadmap.confirm.title.publish"
              components={{ title: <ContentText value={title} /> }}
            />
          </AlertDialogTitle>
          <AlertDialogDescription>
            {description.join(" ")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {asked !== null && asked.privateEditCount > 0 && (
          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden="true" />
            <AlertContent>
              <AlertDescription>
                <p>
                  {t("roadmaps.publishSnapshot.privateEditsWarning", {
                    count: asked.privateEditCount,
                  })}
                </p>
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}
        <AlertDialogFooter>
          <Button
            disabled={pending}
            focusableWhenDisabled
            aria-busy={pending}
            onClick={(event) => {
              confirm(event.currentTarget)
            }}
          >
            {t("roadmaps.publishRoadmap.action.publish")}
          </Button>
          {asked?.canSaveDraftFirst && (
            <Button
              variant="secondary"
              disabled={pending}
              focusableWhenDisabled
              onClick={(event) => {
                saveDraftFirst(event.currentTarget)
              }}
            >
              {t("roadmaps.publishSnapshot.saveDraftFirst")}
            </Button>
          )}
          <AlertDialogCancel disabled={pending}>
            {t("common.cancel")}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
