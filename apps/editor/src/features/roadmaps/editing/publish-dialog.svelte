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
  import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"

  import { usePublishTimingKey } from "../publish-timing-key.svelte.ts"
  import MarkUpdatedCheckbox from "./mark-updated-checkbox.svelte"
  import type { PublishAction } from "./pending-changes-store"
  import { useFocusNoticeOnClose } from "./use-focus-notice-on-close.svelte.ts"
  import WhatChanges from "./what-changes.svelte"

  interface PublishDialogProps {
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
  const {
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
  }: PublishDialogProps = $props()

  const translation = useTranslation()
  const timingKey = usePublishTimingKey()
  const outcome = useFocusNoticeOnClose(
    () => open,
    () => notice(),
  )
  const confirm = useSessionAction(() => {
    outcome.confirmed()
    onConfirm()
  })
</script>

<AlertDialog
  {open}
  onOpenChange={(next: boolean) => {
    if (!next && !publishing) onCancel()
  }}
  onOpenChangeComplete={outcome.onOpenChangeComplete}
>
  <AlertDialogContent finalFocus={() => outcome.finalFocus(returnTo())}>
    <AlertDialogHeader>
      <AlertDialogTitle>
        {translation.t(`roadmaps.publish.dialog.title.${action}`)}
      </AlertDialogTitle>
      <AlertDialogDescription>
        {translation.t(
          action === "publish"
            ? timingKey("roadmaps.publish.dialog.note.publish")
            : "roadmaps.publish.dialog.note.save",
        )}
      </AlertDialogDescription>
    </AlertDialogHeader>
    <WhatChanges {changes} />
    {#if !changes.roadmap.lastUpdated}
      <MarkUpdatedCheckbox
        checked={markUpdated}
        disabled={publishing}
        onCheckedChange={onMarkUpdatedChange}
      />
    {/if}
    <AlertDialogFooter>
      <Button
        disabled={publishing}
        focusableWhenDisabled
        aria-busy={publishing}
        onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
          confirm(event.currentTarget)
        }}
      >
        {translation.t(`roadmaps.publish.action.${action}`)}
      </Button>
      <AlertDialogCancel disabled={publishing}>
        {translation.t("common.cancel")}
      </AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
