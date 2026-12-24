import type { ComponentProps, RefObject } from "react"
import { useTranslation } from "react-i18next"

import { Dialog, DialogContent } from "@/components/ui/dialog"

export interface SidePanelProps extends Pick<
  ComponentProps<typeof DialogContent>,
  "ref" | "initialFocus" | "onKeyDown" | "onPointerDown" | "children"
> {
  open: boolean
  /** A write is under way: the panel stays until it answers. */
  busy?: boolean
  /** Cancel, the close button or Escape was chosen: the caller closes the panel. */
  onClose: () => void
  /**
   * The control that opened it, or a function that reads where focus goes as it closes.
   * Required: left to itself focus goes back to whatever held it as the panel opened,
   * which is not that control in a browser that leaves a clicked button unfocused, as
   * Safari does (DEF-008).
   */
  finalFocus:
    RefObject<HTMLElement | null> | (() => HTMLElement | boolean | null)
  /** Called once it has finished opening (`true`) or closing (`false`). */
  onOpenChangeComplete?: (open: boolean) => void
}

/**
 * The editor's one side panel (STY-078): a modal along the right of the screen, or a
 * sheet from the foot of a phone (`DialogContent`), that a `DialogTitle` in it names.
 * Cancel (a `DialogClose`), the close button and Escape close it, unless it is `busy`; a
 * click outside does nothing.
 */
export function SidePanel({
  open,
  busy = false,
  onClose,
  onOpenChangeComplete,
  ...content
}: SidePanelProps) {
  const { t } = useTranslation()
  return (
    <Dialog
      open={open}
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
      {...(onOpenChangeComplete && { onOpenChangeComplete })}
    >
      <DialogContent
        {...content}
        position="right"
        closeLabel={t("common.close")}
        closeDisabled={busy}
      />
    </Dialog>
  )
}
