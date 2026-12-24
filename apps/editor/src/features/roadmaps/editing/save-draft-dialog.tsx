import { TriangleAlertIcon } from "lucide-react"
import { useEffect, useId, useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import {
  Alert,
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
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import { useSessionAction } from "@/features/auth/session-action"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import { FieldError } from "../components/field-error"
import { formatTimestampDate } from "../format-timestamp-date"
import { useWorkspaceTenant } from "../navigation/workspace-links"
import { MarkUpdatedCheckbox } from "./mark-updated-checkbox"
import { countChanges } from "./pending-changes"
import { useFocusNoticeOnClose } from "./use-focus-notice-on-close"
import { WhatChanges } from "./what-changes"

/** Step inside `SaveDraftDialog`: `2A1` ("draft") or in-place `2A2` ("publish", STY-217 D2). */
export type SaveDraftStep = "draft" | "publish"

export interface SaveDraftDialogProps {
  open: boolean
  /** Current step: `"draft"` (`2A1`) or `"publish"` (`2A2`). */
  step: SaveDraftStep
  /**
   * True only when the user moved from `2A1` to `2A2` via `"Save and publish…"`, so
   * `2A2` renders `Back`; false when `2A2` opened directly from `2B1` or `PublishSnapshotDialog`.
   */
  enteredFromDraft: boolean
  /** Roadmap title as shown in the interface's language (named in `2A2`'s title). */
  title: LocalisedText
  /** Whether the caller holds `roadmap.canPublish` (strictly gates `Save and publish`). */
  canPublish: boolean
  /** Whether publishing these edits leaves the public site with zero items (STY-042). */
  noItems: boolean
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
  onStepChange: (step: SaveDraftStep) => void
  onConfirm: (step: SaveDraftStep) => void
  onCancel: () => void
}

/**
 * API-mode Save to shared draft (`2A1`, STY-187) and in-place Step 2 Save and publish
 * (`2A2`, STY-217 S1, D2): built on `Dialog` + `DialogForm` with `disablePointerDismissal`
 * and a scrollable `DialogBody` holding `WhatChanges`, an inline optional save note
 * (validated against `NOTE_MAX_LENGTH` in trimmed code points, never clipped by HTML
 * `maxLength`, naming the workspace tenant in its audience hint via `<ContentText>`),
 * and "Mark as updated today". Preserves `note` and `markUpdated` across `2A1` ↔ `2A2`,
 * moves focus to Step 2's title on entry from `2A1`, returns focus to `"Save and publish…"`
 * on `Back`, omits `Back` when opened directly, and lets Escape close the whole dialog.
 */
export function SaveDraftDialog({
  open,
  step,
  enteredFromDraft,
  title,
  canPublish,
  noItems,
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
  onStepChange,
  onConfirm,
  onCancel,
}: SaveDraftDialogProps) {
  const { t } = useTranslation()
  const tenant = useWorkspaceTenant()
  const noteId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const shortcutRef = useRef<HTMLButtonElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const submitButtonRef = useRef<HTMLButtonElement>(null)
  const pendingFocusRef = useRef<"title" | "shortcut" | null>(null)
  const outcome = useFocusNoticeOnClose(open, notice)

  // Keep Step 2 mounted while a confirmed save-and-publish is in flight even if read-back
  // flips `canPublish` to false right before the dialog closes.
  const isPublishStep = step === "publish" && (canPublish || publishing)

  useEffect(() => {
    if (!open) {
      pendingFocusRef.current = null
      return
    }
    const target = pendingFocusRef.current
    if (target === null) return
    pendingFocusRef.current = null
    if (target === "title" && isPublishStep) {
      titleRef.current?.focus({ preventScroll: true })
    } else if (target === "shortcut" && !isPublishStep) {
      shortcutRef.current?.focus({ preventScroll: true })
    }
  }, [open, isPublishStep])

  const confirm = useSessionAction(() => {
    outcome.confirmed()
    onConfirm(isPublishStep ? "publish" : "draft")
  })

  const count = countChanges(changes)
  const noteLength = trimmedLength(note)
  const overLimit = tooLong(note, NOTE_MAX_LENGTH)
  const publishedDate = roadmapPublished
    ? formatTimestampDate(publishedAt, t)
    : undefined
  const draftDescription = roadmapPublished
    ? publishedDate !== undefined
      ? t("roadmaps.draftSave.descriptionPublished", {
          count,
          date: publishedDate,
        })
      : t("roadmaps.draftSave.descriptionPublishedFallback", { count })
    : t("roadmaps.draftSave.descriptionUnpublished", { count })

  const publishDescriptionParts: string[] = [
    t("roadmaps.draftSave.saveAndPublish.description", { count }),
  ]
  if (noItems) {
    publishDescriptionParts.push(t("roadmaps.publishRoadmap.confirm.noItems"))
  }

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
          <DialogTitle ref={titleRef} tabIndex={-1}>
            {isPublishStep ? (
              <Trans
                i18nKey="roadmaps.draftSave.saveAndPublish.title"
                components={{ title: <ContentText value={title} /> }}
              />
            ) : (
              t("roadmaps.draftSave.title")
            )}
          </DialogTitle>
          <DialogDescription>
            {isPublishStep
              ? publishDescriptionParts.join(" ")
              : draftDescription}
          </DialogDescription>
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
            {isPublishStep && (
              <Alert variant="warning">
                <TriangleAlertIcon aria-hidden="true" />
                <AlertContent>
                  <AlertTitle>
                    {t("roadmaps.draftSave.saveAndPublish.warningTitle")}
                  </AlertTitle>
                  <AlertDescription>
                    <p>{t("roadmaps.draftSave.saveAndPublish.warningBody")}</p>
                  </AlertDescription>
                </AlertContent>
              </Alert>
            )}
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
            {!isPublishStep && canPublish && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <p className="text-body-xs text-muted-foreground">
                  {t("roadmaps.draftSave.saveAndPublish.readyPrompt")}
                </p>
                <Button
                  ref={shortcutRef}
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={publishing}
                  focusableWhenDisabled
                  onClick={() => {
                    if (publishing) return
                    pendingFocusRef.current = "title"
                    onStepChange("publish")
                  }}
                >
                  {t("roadmaps.draftSave.saveAndPublish.shortcut")}
                </Button>
              </div>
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
              {isPublishStep
                ? t("roadmaps.draftSave.saveAndPublish.confirm")
                : t("roadmaps.publish.action.draft")}
            </Button>
            {isPublishStep && enteredFromDraft && (
              <Button
                type="button"
                variant="secondary"
                disabled={publishing}
                focusableWhenDisabled
                onClick={() => {
                  if (publishing) return
                  pendingFocusRef.current = "shortcut"
                  onStepChange("draft")
                }}
              >
                {t("roadmaps.draftSave.saveAndPublish.back")}
              </Button>
            )}
            <DialogClose disabled={publishing}>
              {t("common.cancel")}
            </DialogClose>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  )
}
