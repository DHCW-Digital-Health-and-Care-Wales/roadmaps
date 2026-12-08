import { useTranslation } from "react-i18next"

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
import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import { useSessionAction } from "@/features/auth/session-action"

import { usePublishTimingKey } from "../publish-timing-key"
import { MarkUpdatedCheckbox } from "./mark-updated-checkbox"
import type { PublishAction } from "./pending-changes-store"
import { useFocusNoticeOnClose } from "./use-focus-notice-on-close"
import { WhatChanges } from "./what-changes"

export interface PublishDialogProps {
  open: boolean
  action: PublishAction
  changes: RoadmapChanges
  publishing: boolean
  /** Whether "Mark as updated today" is ticked, offered unless a date is pending. */
  markUpdated: boolean
  onMarkUpdatedChange: (checked: boolean) => void
  /** The notice saying what the publish came to, where focus goes once confirmed. */
  notice: () => HTMLElement | null
  /** Where focus goes when it closes unconfirmed: by default, what opened it. */
  returnTo: () => HTMLElement | null
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Asks before publishing, saying when the public site shows the changes (S9) and
 * listing them (`WhatChanges`), with "Mark as updated today" unless a date is pending,
 * which is published instead (STY-036 S6, S7). Cancel writes nothing; while the publish
 * is under way it cannot be closed. Once it ends, focus goes to its outcome (STY-052
 * S4). Confirmed after the session has expired, it asks to reconnect first, then
 * publishes (STY-057).
 */
export function PublishDialog({
  open,
  action,
  changes,
  publishing,
  markUpdated,
  onMarkUpdatedChange,
  notice,
  returnTo,
  onConfirm,
  onCancel,
}: PublishDialogProps) {
  const { t } = useTranslation()
  const timingKey = usePublishTimingKey()
  const outcome = useFocusNoticeOnClose(open, notice)
  const confirm = useSessionAction(() => {
    outcome.confirmed()
    onConfirm()
  })

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !publishing) onCancel()
      }}
      onOpenChangeComplete={outcome.onOpenChangeComplete}
    >
      <AlertDialogContent finalFocus={() => outcome.finalFocus(returnTo())}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(`roadmaps.publish.dialog.title.${action}`)}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              action === "publish"
                ? timingKey("roadmaps.publish.dialog.note.publish")
                : "roadmaps.publish.dialog.note.save",
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <WhatChanges changes={changes} />
        {!changes.roadmap.lastUpdated && (
          <MarkUpdatedCheckbox
            checked={markUpdated}
            disabled={publishing}
            onCheckedChange={onMarkUpdatedChange}
          />
        )}
        <AlertDialogFooter>
          <Button
            disabled={publishing}
            focusableWhenDisabled
            aria-busy={publishing}
            onClick={(event) => {
              confirm(event.currentTarget)
            }}
          >
            {t(`roadmaps.publish.action.${action}`)}
          </Button>
          <AlertDialogCancel disabled={publishing}>
            {t("common.cancel")}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
