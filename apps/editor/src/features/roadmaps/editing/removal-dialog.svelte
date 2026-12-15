<script lang="ts">
  import { Button } from "@/components/ui/button"
  import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
  } from "@/components/ui/dialog"
  import { Trans, useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import type { RemovalDialogProps } from "./removal-dialog-types"

  /**
   * The question Remove asks first (STY-049 S1): when the item leaves the roadmap, with
   * "Move to Not doing" first, which shows readers the work was dropped (D3), then
   * Remove, then Cancel. It only keeps a pending change, so it works while the session
   * has expired. Cancel, the close button and Escape close it; a click outside does
   * nothing (EPC-011, _The dialogs_). It moves no focus as it closes: where focus goes
   * depends on what was chosen, which the page sees to (`onClosed`).
   */
  const {
    open,
    title: itemTitle,
    action,
    isNew,
    offersNotDoing,
    onMoveToNotDoing,
    onRemove,
    onClose,
    onClosed,
  }: RemovalDialogProps = $props()

  const translation = useTranslation()
  const description = $derived([
    translation.t(`roadmaps.edit.removal.when.${isNew ? "new" : action}`),
    ...(offersNotDoing
      ? [translation.t(`roadmaps.edit.removal.notDoing.${action}`)]
      : []),
  ])
</script>

<Dialog
  {open}
  disablePointerDismissal
  onOpenChange={(next: boolean) => {
    if (!next) onClose()
  }}
  onOpenChangeComplete={(next: boolean) => {
    if (!next) onClosed()
  }}
>
  <DialogContent finalFocus={false} closeLabel={translation.t("common.close")}>
    <DialogHeader>
      <DialogTitle>
        <Trans i18nKey="roadmaps.edit.removal.title">
          {#snippet title()}
            <ContentText value={itemTitle} />
          {/snippet}
        </Trans>
      </DialogTitle>
      <DialogDescription>{description.join(" ")}</DialogDescription>
    </DialogHeader>
    <DialogFooter>
      {#if offersNotDoing}
        <Button onclick={onMoveToNotDoing}>
          {translation.t("roadmaps.edit.removal.moveToNotDoing")}
        </Button>
      {/if}
      <Button variant="destructive" onclick={onRemove}>
        {translation.t("roadmaps.edit.removal.confirm")}
      </Button>
      <DialogClose>{translation.t("common.cancel")}</DialogClose>
    </DialogFooter>
  </DialogContent>
</Dialog>
