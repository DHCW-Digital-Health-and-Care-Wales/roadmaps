<script lang="ts">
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
  import { useTranslation } from "@/i18n"

  interface DiscardDialogProps {
    open: boolean
    finalFocus: () => HTMLElement | boolean
    onDiscard: () => void
    onCancel: () => void
  }

  /** Asks before discarding every pending change to the roadmap (S6). */
  const { open, finalFocus, onDiscard, onCancel }: DiscardDialogProps = $props()

  const translation = useTranslation()
</script>

<AlertDialog
  {open}
  onOpenChange={(next: boolean) => {
    if (!next) onCancel()
  }}
>
  <AlertDialogContent {finalFocus}>
    <AlertDialogHeader>
      <AlertDialogTitle>
        {translation.t("roadmaps.publish.discard.title")}
      </AlertDialogTitle>
      <AlertDialogDescription>
        {translation.t("roadmaps.publish.discard.description")}
      </AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <Button variant="destructive" onclick={onDiscard}>
        {translation.t("roadmaps.publish.discard.confirm")}
      </Button>
      <AlertDialogCancel>{translation.t("common.cancel")}</AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
