<script lang="ts" module>
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  export interface UnassignRoadmapsQuestionProps {
    open: boolean
    name: string
    /** The roadmaps to unassign, in title order. */
    roadmaps: readonly Roadmap[]
    /** Of those, the roadmaps no other lead would be left on. */
    leaderless: readonly Roadmap[]
    onConfirm: () => void
    onClose: () => void
    /** Once it has closed, its closing animation done. */
    onClosed: () => void
    returnTo: () => HTMLElement | null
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
  import { Button } from "@/components/ui/button"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { Trans, useTranslation } from "@/i18n"

  /** How many roadmaps the question names before counting the rest (D6). */
  const NAMED = 3

  /**
   * Before `Save changes` unassigns a member from roadmaps they keep the role to edit
   * (STY-169 D6, `1B6`, `3B2`): which, in title order, the first three named; that their
   * edit access ends straight away and their unpublished changes can no longer be
   * published; and whether any roadmap is left with no lead. Cancel takes focus, and
   * closing returns it to Save changes, as does `open` turning false under it.
   */
  const {
    open,
    name,
    roadmaps,
    leaderless,
    onConfirm,
    onClose,
    onClosed,
    returnTo,
  }: UnassignRoadmapsQuestionProps = $props()

  const translation = useTranslation()
  let cancelButton = $state<HTMLButtonElement | null>(null)
  const confirm = useSessionAction(() => {
    onConfirm()
  })

  const count = $derived(roadmaps.length)
  const first = $derived(roadmaps[0])
  const firstLeaderless = $derived(leaderless[0])
  const more = $derived(count - NAMED)
</script>

<AlertDialog
  {open}
  onOpenChange={(next: boolean) => {
    if (!next) onClose()
  }}
  onOpenChangeComplete={(next: boolean) => {
    if (!next) onClosed()
  }}
>
  <AlertDialogContent initialFocus={() => cancelButton} finalFocus={returnTo}>
    <AlertDialogHeader>
      <AlertDialogTitle class="wrap-anywhere">
        <Trans
          i18nKey="members.manage.unassign.title"
          {count}
          values={{ name, count }}
        >
          {#snippet title()}
            {#if first}
              <ContentText value={first.title} />
            {/if}
          {/snippet}
        </Trans>
      </AlertDialogTitle>
      <!-- A list can't sit in a paragraph, so the description is a block of them. -->
      <AlertDialogDescription as="div" class="flex flex-col gap-2">
        {#if count > 1}
          <div class="flex flex-col gap-1">
            <ul class="list-disc ps-6 wrap-anywhere">
              {#each roadmaps.slice(0, NAMED) as roadmap (roadmap.id)}
                <li>
                  <ContentText value={roadmap.title} />
                </li>
              {/each}
            </ul>
            {#if more > 0}
              <p>
                {translation.t("members.manage.unassign.others", {
                  count: more,
                })}
              </p>
            {/if}
          </div>
        {/if}
        <p>{translation.t("members.manage.unassign.description", { count })}</p>
        {#if firstLeaderless}
          <p class="wrap-anywhere">
            <Trans
              i18nKey="members.manage.unassign.lastLead"
              count={leaderless.length}
              values={{ count: leaderless.length }}
            >
              {#snippet title()}
                <ContentText value={firstLeaderless.title} />
              {/snippet}
            </Trans>
          </p>
        {/if}
      </AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <Button
        variant="destructive"
        onclick={(
          event: MouseEvent & {
            currentTarget: EventTarget & HTMLButtonElement
          },
        ) => {
          confirm(event.currentTarget)
        }}
      >
        {translation.t("members.manage.unassign.confirm")}
      </Button>
      <AlertDialogCancel bind:ref={cancelButton}>
        {translation.t("common.cancel")}
      </AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
