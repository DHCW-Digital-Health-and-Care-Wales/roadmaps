import { useRef } from "react"
import { useTranslation } from "react-i18next"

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
import { Input } from "@/components/ui/input"

export interface LinkRefusedDialogProps {
  open: boolean
  /** The address the browser wouldn't copy. */
  address: string
  onClose: () => void
  finalFocus: () => HTMLElement | boolean
}

/** The address of an item, selected to copy by hand, as the browser refused to (STY-316 S3). */
export function LinkRefusedDialog({
  open,
  address,
  onClose,
  finalFocus,
}: LinkRefusedDialogProps) {
  const { t } = useTranslation()
  const addressRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog
      open={open}
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        closeLabel={t("common.close")}
        initialFocus={addressRef}
        finalFocus={finalFocus}
      >
        <DialogHeader>
          <DialogTitle>
            {t("roadmaps.items.menu.copyRefused.title")}
          </DialogTitle>
          <DialogDescription>
            {t("roadmaps.items.menu.copyRefused.description")}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <Input
            ref={addressRef}
            variant="mono"
            readOnly
            value={address}
            aria-label={t("roadmaps.items.menu.copyRefused.address")}
            onFocus={(event) => {
              event.currentTarget.select()
            }}
          />
        </DialogBody>
        <DialogFooter>
          <DialogClose variant="default">
            {t("roadmaps.snapshots.history.done")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
