import { useId, useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  NOTE_MAX_LENGTH,
  tooLong,
  trimmedLength,
} from "@/domain/roadmap/field-length"
import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import { useSessionAction } from "@/features/auth/session-action"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import { FieldError } from "../components/field-error"
import { useWorkspaceTenant } from "../navigation/workspace-links"
import { formatPublishedDate } from "../format-published-date"
import { MarkUpdatedCheckbox } from "./mark-updated-checkbox"
import { countChanges } from "./pending-changes"
import { useFocusNoticeOnClose } from "./use-focus-notice-on-close"
import { WhatChanges } from "./what-changes"

export interface SaveDraftDialogProps {
  open: boolean
  changes: RoadmapChanges
  /** Whether the roadmap currently has an active public version. */
  roadmapPublished: boolean
  /** ISO-8601 timestamp of the currently published version, when published. */
  publishedAt?: string | undefined
  publishing: boolean
  /** In-memory save note (never written to `PUT …/scratch`, STY-187 D10). */
  note: string
  onNoteChange: (value: string) => void
  /** Whether "Mark as updated today" is ticked, offered unless a date is pending. */
  markUpdated: boolean
  onMarkUpdatedChange: (checked: boolean) => void
  /** The notice saying what the save came to, where focus goes once confirmed. */
  notice: () => HTMLElement | null
  /** Where focus goes when it closes unconfirmed. */
  returnTo: () => HTMLElement | null
  onConfirm: () => void
  onCancel: () => void
}

/**
 * API-mode Save to shared draft dialog (`2A1`, STY-187 S1, D6, D10): built on `Dialog` +
 * `DialogForm` with `disablePointerDismissal` and a scrollable `DialogBody` holding
 * `WhatChanges`, an inline optional save note (validated against `NOTE_MAX_LENGTH` in
 * trimmed code points, never clipped by HTML `maxLength`, naming the workspace tenant in
 * its audience hint via `<ContentText>`), and "Mark as updated today". Keeps `note` and
 * `markUpdated` strictly in memory across Cancel, conflicts, failures and `not-listed`.
 */
export function SaveDraftDialog({
  open,
  changes,
  roadmapPublished,
  publishedAt,
  publishing,
  note,
  onNoteChange,
  markUpdated,
  onMarkUpdatedChange,
  notice,
  returnTo,
  onConfirm,
  onCancel,
}: SaveDraftDialogProps) {
  const { t } = useTranslation()
  const tenant = useWorkspaceTenant()
  const noteId = useId()
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const submitButtonRef = useRef<HTMLButtonElement>(null)
  const outcome = useFocusNoticeOnClose(open, notice)

  const confirm = useSessionAction(() => {
    outcome.confirmed()
    onConfirm()
  })

  const count = countChanges(changes)
  const noteLength = trimmedLength(note)
  const overLimit = tooLong(note, NOTE_MAX_LENGTH)
  const publishedDate = roadmapPublished
    ? formatPublishedDate(publishedAt, t)
    : undefined
  const description = roadmapPublished
    ? publishedDate !== undefined
      ? t("roadmaps.draftSave.descriptionPublished", {
          count,
          date: publishedDate,
        })
      : t("roadmaps.draftSave.descriptionPublishedFallback", { count })
    : t("roadmaps.draftSave.descriptionUnpublished", { count })

  const counterId = `${noteId}-counter`
  const hintId = `${noteId}-hint`
  const errorId = `${noteId}-error`
  const describedBy = [counterId, hintId, overLimit ? errorId : null]
    .filter((each) => each !== null)
    .join(" ")

  return (
    <Dialog
      open={open}
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next && !publishing) onCancel()
      }}
      onOpenChangeComplete={outcome.onOpenChangeComplete}
    >
      <DialogContent
        closeLabel={t("common.close")}
        closeDisabled={publishing}
        finalFocus={() => outcome.finalFocus(returnTo())}
      >
        <DialogHeader>
          <DialogTitle>{t("roadmaps.draftSave.title")}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogForm
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            if (publishing) return
            if (overLimit) {
              noteRef.current?.focus()
              return
            }
            confirm(submitButtonRef.current)
          }}
        >
          <DialogBody>
            <WhatChanges changes={changes} />
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <Label htmlFor={noteId}>
                  {t("roadmaps.draftSave.note.label")}
                </Label>
                <span
                  id={counterId}
                  className={cn(
                    "shrink-0 text-body-xs",
                    overLimit
                      ? "font-bold text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {t("roadmaps.draftSave.note.counter", {
                    count: noteLength,
                    max: NOTE_MAX_LENGTH,
                  })}
                </span>
              </div>
              {overLimit && (
                <FieldError id={errorId}>
                  {t("roadmaps.edit.tooLong", { max: NOTE_MAX_LENGTH })}
                </FieldError>
              )}
              <Textarea
                ref={noteRef}
                id={noteId}
                rows={3}
                value={note}
                disabled={publishing}
                aria-invalid={overLimit ? true : undefined}
                aria-describedby={describedBy}
                onChange={(event) => {
                  onNoteChange(event.target.value)
                }}
              />
              <p id={hintId} className="text-body-xs text-muted-foreground">
                {tenant ? (
                  <Trans
                    i18nKey="roadmaps.draftSave.note.hint"
                    components={{
                      organisation: <ContentText value={tenant.name} />,
                    }}
                  />
                ) : (
                  t("roadmaps.draftSave.note.hintGeneric")
                )}
              </p>
              <p
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="sr-only"
              >
                {overLimit
                  ? t("roadmaps.draftSave.note.overLimitAnnouncement", {
                      count: noteLength,
                      max: NOTE_MAX_LENGTH,
                    })
                  : ""}
              </p>
            </div>
            {!changes.roadmap.lastUpdated && (
              <MarkUpdatedCheckbox
                checked={markUpdated}
                disabled={publishing}
                onCheckedChange={onMarkUpdatedChange}
              />
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              ref={submitButtonRef}
              type="submit"
              disabled={publishing}
              focusableWhenDisabled
              aria-busy={publishing}
            >
              {t("roadmaps.publish.action.draft")}
            </Button>
            <DialogClose disabled={publishing}>
              {t("common.cancel")}
            </DialogClose>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  )
}
