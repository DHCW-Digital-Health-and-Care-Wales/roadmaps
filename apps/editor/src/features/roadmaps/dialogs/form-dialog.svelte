<script lang="ts">
  import { useEditSurface } from "@/components/edit-surface/use-edit-surface"
  import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
  } from "@/components/ui/dialog"
  import { useTranslation } from "@/i18n"

  import type { FormDialogProps } from "./dialog-types"

  /**
   * A form in a dialog, as EPC-011's _The dialogs_ sets for every one: modal, named by its
   * heading, with focus in its first field as it opens and back on the control that opened
   * it as it closes (its `opener`). Cancel, the close button at its top right and Escape
   * close it; a click outside does nothing. On a phone it fills the width from the foot of
   * the screen, and it scrolls when it is taller than the screen, as one piece. Where there
   * is room (`DialogContent`), the heading and the close button stay at the top and the
   * form's buttons at the foot while its fields scroll. A Product Lead who chose to edit in
   * a side panel (STY-077) has it open along the right of the screen instead, the same
   * dialog placed elsewhere.
   */
  const {
    open,
    title,
    busy = false,
    onClose,
    opener,
    children,
  }: FormDialogProps = $props()

  const translation = useTranslation()
  const titleId = $props.id()
  const editSurface = useEditSurface()
</script>

<Dialog
  {open}
  disablePointerDismissal
  onOpenChange={(next: boolean) => {
    if (!next && !busy) onClose()
  }}
>
  <DialogContent
    finalFocus={opener}
    closeLabel={translation.t("common.close")}
    closeDisabled={busy}
    position={editSurface.surface === "panel" ? "right" : "center"}
  >
    <DialogHeader>
      <DialogTitle id={titleId}>{title}</DialogTitle>
    </DialogHeader>
    {@render children(titleId)}
  </DialogContent>
</Dialog>
