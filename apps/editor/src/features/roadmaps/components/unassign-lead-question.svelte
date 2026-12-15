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
  import type { Lead } from "@/domain/assignments/roadmap-assignments"
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import { Trans, useTranslation } from "@/i18n"
  import { formatNameList } from "@/i18n/format-name-list"

  import ContentText from "./content-text.svelte"

  interface UnassignLeadQuestionProps {
    lead: Lead
    self: boolean
    title: LocalisedText
    /** The leads who stay. */
    others: readonly Lead[]
    pendingCount: number
    busy: boolean
    onConfirm: (from: HTMLElement | null) => void
    onClose: () => void
    finalFocus: () => HTMLElement | boolean
  }

  /**
   * Unassigning a lead (`3B2`), or the person unassigning themselves (`3A3`, D2): what it
   * ends, any pending edits of theirs it discards, and who leads the roadmap after it, or
   * that no one will (D4). Cancel takes focus; the destructive action is the only solid red
   * on the page. Neither closes while the change is being made.
   */
  const {
    lead,
    self,
    title: roadmapTitle,
    others,
    pendingCount,
    busy,
    onConfirm,
    onClose,
    finalFocus,
  }: UnassignLeadQuestionProps = $props()

  const translation = useTranslation()
  let cancelEl = $state<HTMLButtonElement | null>(null)

  const name = $derived(lead.displayName)
  const discards = $derived(self && pendingCount > 0)
</script>

<AlertDialog
  open
  onOpenChange={(next: boolean) => {
    if (!next && !busy) onClose()
  }}
>
  <AlertDialogContent initialFocus={() => cancelEl} {finalFocus}>
    <AlertDialogHeader>
      <AlertDialogTitle class="wrap-anywhere">
        <Trans
          i18nKey={self
            ? "roadmaps.assignedLeads.unassign.titleSelf"
            : "roadmaps.assignedLeads.unassign.title"}
          values={{ name }}
        >
          {#snippet title()}
            <ContentText value={roadmapTitle} />
          {/snippet}
        </Trans>
      </AlertDialogTitle>
      <AlertDialogDescription class="flex flex-col gap-2">
        <span>
          {translation.t(
            self
              ? "roadmaps.assignedLeads.unassign.descriptionSelf"
              : "roadmaps.assignedLeads.unassign.description",
          )}
        </span>
        {#if discards}
          <span>
            {translation.t("roadmaps.assignedLeads.unassign.discards", {
              count: pendingCount,
            })}
          </span>
        {/if}
        <span class="wrap-anywhere">
          {#if others.length === 0}
            {translation.t("roadmaps.assignedLeads.unassign.lastLead")}
          {:else}
            <!-- Every lead who stays, as the panel names them all. -->
            {translation.t("roadmaps.assignedLeads.unassign.remains", {
              count: others.length,
              names: formatNameList(
                others.map((other) => other.displayName),
                translation.t,
                { max: others.length },
              ),
            })}
          {/if}
        </span>
        {#if !self}
          <span class="wrap-anywhere">
            {translation.t("roadmaps.assignedLeads.unassign.again", { name })}
          </span>
        {/if}
      </AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <Button
        variant="destructive"
        disabled={busy}
        focusableWhenDisabled
        aria-busy={busy}
        onclick={(
          event: MouseEvent & {
            currentTarget: EventTarget & HTMLButtonElement
          },
        ) => {
          onConfirm(event.currentTarget)
        }}
      >
        {#if self}
          {translation.t(
            discards
              ? "roadmaps.assignedLeads.unassign.confirmSelfDiscarding"
              : "roadmaps.assignedLeads.unassign.confirmSelf",
          )}
        {:else}
          {translation.t("roadmaps.assignedLeads.unassign.confirm", { name })}
        {/if}
      </Button>
      <AlertDialogCancel bind:ref={cancelEl} disabled={busy}>
        {translation.t("common.cancel")}
      </AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
