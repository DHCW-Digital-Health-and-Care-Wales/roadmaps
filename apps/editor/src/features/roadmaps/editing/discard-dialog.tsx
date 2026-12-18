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

export type DiscardDialogVariant = "sheets" | "api" | "tab-only" | "unreadable"

export interface DiscardDialogProps {
  open: boolean
  /** Copy variant: `"sheets"` preserves Google Sheets mode; API modes use plain-English private-edits copy. */
  variant?: DiscardDialogVariant | undefined
  /** A server discard (`DELETE …/scratch`) is in flight. */
  busy?: boolean | undefined
  finalFocus: () => HTMLElement | boolean
  onDiscard: () => void
  onCancel: () => void
}

const COPY_KEYS = {
  sheets: {
    title: "roadmaps.publish.discard.title",
    description: "roadmaps.publish.discard.description",
    confirm: "roadmaps.publish.discard.confirm",
  },
  api: {
    title: "roadmaps.privateEdits.discard.title",
    description: "roadmaps.privateEdits.discard.description",
    confirm: "roadmaps.privateEdits.discard.confirm",
  },
  "tab-only": {
    title: "roadmaps.privateEdits.discard.tabOnlyTitle",
    description: "roadmaps.privateEdits.discard.tabOnlyDescription",
    confirm: "roadmaps.privateEdits.discard.tabOnlyConfirm",
  },
  unreadable: {
    title: "roadmaps.privateEdits.discard.unreadableTitle",
    description: "roadmaps.privateEdits.discard.unreadableDescription",
    confirm: "roadmaps.privateEdits.discard.unreadableConfirm",
  },
} as const

/** Asks before discarding pending changes / private edits for the roadmap (STY-025 S6, STY-186 1A5/1A6). */
export function DiscardDialog({
  open,
  variant = "sheets",
  busy = false,
  finalFocus,
  onDiscard,
  onCancel,
}: DiscardDialogProps) {
  const { t } = useTranslation()
  const copy = COPY_KEYS[variant]

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onCancel()
      }}
    >
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t(copy.title)}</AlertDialogTitle>
          <AlertDialogDescription>{t(copy.description)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            variant="destructive"
            disabled={busy}
            focusableWhenDisabled
            aria-busy={busy}
            onClick={() => {
              if (!busy) onDiscard()
            }}
          >
            {t(copy.confirm)}
          </Button>
          <AlertDialogCancel disabled={busy}>
            {t("common.cancel")}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
