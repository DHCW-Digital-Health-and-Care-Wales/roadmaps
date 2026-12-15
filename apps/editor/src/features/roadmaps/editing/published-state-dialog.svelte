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
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { Trans, useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import { usePublishTimingKey } from "../publish-timing-key.svelte.ts"
  import MarkUpdatedCheckbox from "./mark-updated-checkbox.svelte"
  import { countChanges } from "./pending-changes"
  import { useFocusNoticeOnClose } from "./use-focus-notice-on-close.svelte.ts"
  import type { PublishedState } from "./use-published-state.svelte.ts"
  import WhatChanges from "./what-changes.svelte"

  interface PublishedStateDialogProps {
    state: PublishedState
    /** The roadmap's title, as shown in the interface's language. */
    title: LocalisedText
    /**
     * The notice saying what the write came to, where focus goes once it is confirmed: its
     * own, or the refusal of the changes it sent (STY-052 D21).
     */
    notice: () => HTMLElement | null
    /** Where focus can return if the trigger has gone. */
    returnTo: () => HTMLElement | null
  }

  /**
   * The dialog that asks before publishing or unpublishing a roadmap, saying when the
   * public site shows the change, when it would show the roadmap with no items (STY-042
   * S3), and what happens to pending edits: published with it ("Save and publish", S5),
   * and then listed (`WhatChanges`, STY-047 S1), or left pending (S7), and, when
   * publishing, "Mark as updated today" (STY-036 D10). It can't be closed while the write
   * is under way; once confirmed, focus goes to the notice saying what it came to, at the
   * foot (STY-052 D21). Confirmed after the session has expired, it asks to reconnect
   * first, then carries on (STY-057).
   */
  const {
    state: publishedState,
    title: roadmapTitle,
    notice,
    returnTo,
  }: PublishedStateDialogProps = $props()

  const translation = useTranslation()
  const timingKey = usePublishTimingKey()
  const outcome = useFocusNoticeOnClose(
    () => publishedState.open,
    () => notice(),
  )
  const confirm = useSessionAction(() => {
    outcome.confirmed()
    publishedState.confirm()
  })

  const asked = $derived(publishedState.asked)
  const count = $derived(countChanges(asked.changes))
  const sendsChanges = $derived(asked.publishing && count > 0)
  const askedVerb = $derived(
    asked.publishing ? ("publish" as const) : ("unpublish" as const),
  )
  const description = $derived.by(() => {
    const lines: string[] = [
      translation.t(
        timingKey(`roadmaps.publishRoadmap.confirm.note.${askedVerb}`),
      ),
    ]
    if (asked.noItems) {
      lines.push(translation.t("roadmaps.publishRoadmap.confirm.noItems"))
    }
    if (count > 0) {
      lines.push(
        translation.t(
          asked.publishing
            ? "roadmaps.publishRoadmap.confirm.withChanges"
            : "roadmaps.publishRoadmap.confirm.keepsChanges",
          { count },
        ),
      )
    }
    return lines.join(" ")
  })
</script>

<AlertDialog
  open={publishedState.open}
  onOpenChange={(next: boolean) => {
    if (!next) publishedState.cancel()
  }}
  onOpenChangeComplete={outcome.onOpenChangeComplete}
>
  <AlertDialogContent finalFocus={() => outcome.finalFocus(returnTo())}>
    <AlertDialogHeader>
      <AlertDialogTitle>
        <Trans i18nKey={`roadmaps.publishRoadmap.confirm.title.${askedVerb}`}>
          {#snippet title()}
            <ContentText value={roadmapTitle} />
          {/snippet}
        </Trans>
      </AlertDialogTitle>
      <AlertDialogDescription>{description}</AlertDialogDescription>
    </AlertDialogHeader>
    {#if sendsChanges}
      <WhatChanges changes={asked.changes} />
    {/if}
    {#if publishedState.offersMarkUpdated}
      <MarkUpdatedCheckbox
        checked={publishedState.markUpdated}
        disabled={publishedState.pending}
        onCheckedChange={publishedState.setMarkUpdated}
      />
    {/if}
    <AlertDialogFooter>
      <Button
        disabled={!publishedState.available}
        focusableWhenDisabled
        aria-busy={publishedState.pending}
        onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
          confirm(event.currentTarget)
        }}
      >
        {sendsChanges
          ? translation.t("roadmaps.publishRoadmap.confirm.saveAndPublish")
          : translation.t(`roadmaps.publishRoadmap.action.${askedVerb}`)}
      </Button>
      <AlertDialogCancel disabled={publishedState.pending}>
        {translation.t("common.cancel")}
      </AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
