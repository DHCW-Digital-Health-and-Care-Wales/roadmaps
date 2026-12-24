import type { UseMutationResult } from "@tanstack/react-query"
import { useId, useRef, useState, type ReactNode, type RefObject } from "react"
import { Trans, useTranslation } from "react-i18next"

import { AlertDialog } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTextBody,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Category } from "@/domain/roadmap/category"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RetirementOutcome } from "@/domain/roadmap/tenant-lists-admin-repository"
import { useSessionAction } from "@/features/auth/session-action"
import { toAppError, type AppError } from "@/lib/errors"

import { ContentText } from "../components/content-text"
import type { ListWriteScope } from "../hooks/use-list-write"
import { ListWriteFailed, type ListNotice } from "./list-notices"

/** What a section gives the dialog that retires or reinstates one of its entries. */
export interface RetirementDialogState {
  open: boolean
  /** A write is under way, or the dialog is closing. */
  busy: boolean
  /** Cancel, the close button or Escape was chosen. */
  onClose: () => void
  /** Closes the dialog, with what it did, if anything. */
  onDone: (notice: ListNotice | null) => void
  finalFocus: () => HTMLElement | boolean | null
  onOpenChangeComplete: (open: boolean) => void
}

/** The entry to retire or reinstate, as it was when the dialog opened, and its list. */
export interface RetirementTarget<Entry extends Category | Organisation> {
  list: "categories" | "organisations"
  entry: Entry
  write: UseMutationResult<
    RetirementOutcome<Entry>,
    unknown,
    Entry,
    ListWriteScope
  >
}

export interface RetirementDialogProps<Entry extends Category | Organisation>
  extends RetirementDialogState, RetirementTarget<Entry> {
  action: "retire" | "reinstate"
  /** Whether it can be confirmed yet. */
  ready?: boolean
  cancelRef: RefObject<HTMLButtonElement | null>
  /** More to know before confirming, which scrolls between the title and the buttons. */
  children?: ReactNode
}

/**
 * Asks before a shared list's entry is retired or reinstated (STY-247 D11): what it means
 * under the title, with Cancel focused first. A write that fails says why in the dialog,
 * which can then be confirmed again.
 *
 * An alert dialog in `DialogContent`'s parts, not `AlertDialogContent`, which scrolls as one
 * piece: these keep both buttons in view, wherever dialogs pin them, however much is between.
 */
export function RetirementDialog<Entry extends Category | Organisation>({
  action,
  list,
  entry,
  write,
  ready = true,
  cancelRef,
  open,
  busy,
  onClose,
  onDone,
  finalFocus,
  onOpenChangeComplete,
  children,
}: RetirementDialogProps<Entry>) {
  const { t } = useTranslation()
  const titleId = useId()
  const bodyRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<AppError | null>(null)

  const confirm = useSessionAction(() => {
    // Not `ready`, which reconnecting unsets as it reads again: it was, when confirmed.
    if (busy) return
    setError(null)
    write.mutate(entry, {
      onSuccess: (outcome) => {
        switch (outcome.status) {
          case "saved":
            onDone({
              kind: action === "retire" ? "retired" : "reinstated",
              name: outcome.entry.name,
            })
            return
          case "not-found":
            onDone({
              kind: "gone",
              messageKey: `roadmaps.families.${list}.gone`,
            })
            return
          case "unconfirmed":
            // The app is held, saying the list may have been saved (DEF-015).
            onDone(null)
            return
        }
      },
      onError: (cause) => {
        setError(toAppError(cause))
      },
    })
  })

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
      onOpenChangeComplete={onOpenChangeComplete}
    >
      <DialogContent
        closeLabel={t("common.close")}
        closeDisabled={busy}
        initialFocus={cancelRef}
        finalFocus={finalFocus}
      >
        <DialogHeader>
          <DialogTitle id={titleId} className="wrap-anywhere">
            <Trans
              i18nKey={`roadmaps.sharedLists.${action}Title`}
              components={{ name: <ContentText value={entry.name} /> }}
            />
          </DialogTitle>
          <DialogDescription>
            {t(`roadmaps.families.${list}.${action}.description`)}
          </DialogDescription>
        </DialogHeader>
        {(error !== null || children !== undefined) && (
          <DialogTextBody ref={bodyRef} aria-labelledby={titleId}>
            {error && (
              <ListWriteFailed
                title={t(`roadmaps.families.${list}.failed.${action}`)}
                subject={list}
                error={error}
                onDismiss={() => {
                  setError(null)
                  cancelRef.current?.focus()
                }}
              />
            )}
            {children}
          </DialogTextBody>
        )}
        <DialogFooter>
          <Button
            disabled={busy || !ready}
            focusableWhenDisabled
            aria-busy={busy}
            onClick={(event) => {
              confirm(event.currentTarget)
            }}
          >
            {t(`roadmaps.families.${list}.${action}.confirm`)}
          </Button>
          <DialogClose ref={cancelRef} disabled={busy}>
            {t("common.cancel")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </AlertDialog>
  )
}

/** Reinstating an entry, which needs nothing more to be known (STY-247 D11). */
export function ReinstateDialog<Entry extends Category | Organisation>(
  props: RetirementDialogState & RetirementTarget<Entry>,
) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  return (
    <RetirementDialog {...props} action="reinstate" cancelRef={cancelRef} />
  )
}
