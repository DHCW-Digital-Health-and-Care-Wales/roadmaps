<script lang="ts" module>
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  export interface FamilyChangeDialogProps {
    open: boolean
    /** The family's name, shown in the interface's language. */
    name: LocalisedText
    /** The roadmaps the change rewrites. */
    members: readonly Roadmap[]
    /** Whether a re-read found these roadmaps different from those confirmed (S8). */
    membersChanged: boolean
    saving: boolean
    /** Whether saving is available: only with a usable family list (S7). */
    available: boolean
    /** Whether closing returns focus to the control that opened it. */
    returnFocus: () => boolean
    /** Called once the dialog has finished closing. */
    onClosed: () => void
    onConfirm: () => void
    onCancel: () => void
  }
</script>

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
  import { Badge } from "@/components/ui/badge"
  import { Button } from "@/components/ui/button"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { Trans, useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import { usePublishTimingKey } from "../publish-timing-key.svelte.ts"

  /**
   * Asks before a change that rewrites roadmaps, naming each and marking those published,
   * and when the public site shows it (S3). Says nothing about Welsh (S9). Cancel writes
   * nothing; while the change is under way it cannot be closed. Confirmed after the
   * session has expired, it asks to reconnect first, then saves (STY-057).
   */
  const {
    open,
    name: familyName,
    members,
    membersChanged,
    saving,
    available,
    returnFocus,
    onClosed,
    onConfirm,
    onCancel,
  }: FamilyChangeDialogProps = $props()

  const translation = useTranslation()
  const timingKey = usePublishTimingKey()
  const published = $derived(members.some((roadmap) => roadmap.published))
  const confirm = useSessionAction(() => {
    onConfirm()
  })
</script>

<AlertDialog
  {open}
  onOpenChange={(next: boolean) => {
    if (!next && !saving) onCancel()
  }}
  onOpenChangeComplete={(next: boolean) => {
    if (!next) onClosed()
  }}
>
  <AlertDialogContent finalFocus={returnFocus}>
    <AlertDialogHeader>
      <AlertDialogTitle>
        <Trans i18nKey="roadmaps.families.confirm.title">
          {#snippet name()}
            <ContentText value={familyName} />
          {/snippet}
        </Trans>
      </AlertDialogTitle>
      <AlertDialogDescription>
        {#if membersChanged}
          <span class="mb-2 block font-bold text-foreground">
            {translation.t("roadmaps.families.confirm.membersChanged")}
          </span>
        {/if}
        {translation.t("roadmaps.families.confirm.roadmaps", {
          count: members.length,
        })}
      </AlertDialogDescription>
    </AlertDialogHeader>
    {#if members.length > 0}
      <ul class="flex list-disc flex-col gap-1.5 pl-5">
        {#each members as roadmap (roadmap.id)}
          <li class="wrap-break-word">
            <span class="font-bold">
              <ContentText value={roadmap.title} />
            </span>
            {#if roadmap.published}
              <Badge variant="info">
                {translation.t("roadmaps.families.published")}
              </Badge>
            {/if}
          </li>
        {/each}
      </ul>
      <p>
        {translation.t(
          published
            ? timingKey("roadmaps.families.confirm.public")
            : "roadmaps.families.confirm.notPublic",
        )}
      </p>
    {/if}
    <AlertDialogFooter>
      <Button
        disabled={saving || !available}
        focusableWhenDisabled
        aria-busy={saving}
        onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
          confirm(event.currentTarget)
        }}
      >
        {translation.t("roadmaps.families.confirm.action")}
      </Button>
      <AlertDialogCancel disabled={saving}>
        {translation.t("common.cancel")}
      </AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
