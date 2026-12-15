<script lang="ts">
  import { CircleCheck } from "@lucide/svelte"
  import { onMount } from "svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import { Trans, useTranslation } from "@/i18n"

  import ContentText from "./content-text.svelte"

  interface LeftRoadmapNoticeProps {
    /** The roadmap's title, as shown in the interface's language. */
    title: LocalisedText
    /** The person's pending edits on it were discarded. */
    discarded: boolean
    /** The roadmap is now read-only to them. */
    viewOnly: boolean
    onDismiss: () => void
  }

  /**
   * Says, above a roadmap's page, that the person has unassigned themselves from it, and
   * what became of their pending edits (STY-168 D7, `3C4`). It takes focus as it shows, as
   * the panel it replaces had it, and stays until dismissed.
   */
  const {
    title: roadmapTitle,
    discarded,
    viewOnly,
    onDismiss,
  }: LeftRoadmapNoticeProps = $props()

  const translation = useTranslation()
  let noticeEl = $state<HTMLDivElement | null>(null)

  onMount(() => {
    noticeEl?.focus()
  })

  const body = $derived(
    viewOnly
      ? translation.t(
          discarded
            ? "roadmaps.assignedLeads.left.discarded"
            : "roadmaps.assignedLeads.left.viewOnly",
        )
      : discarded
        ? translation.t("roadmaps.assignedLeads.left.discardedOnly")
        : null,
  )
</script>

{#snippet noticeTitle()}
  <Trans i18nKey="roadmaps.assignedLeads.left.title">
    {#snippet title()}
      <ContentText value={roadmapTitle} />
    {/snippet}
  </Trans>
{/snippet}

<DismissibleNotice
  bind:ref={noticeEl}
  tabindex={-1}
  role="status"
  variant="success"
  Icon={CircleCheck}
  title={noticeTitle}
  {onDismiss}
  class="max-w-2xl outline-none focus-visible:focus-ring"
>
  {#if body}
    <p>{body}</p>
  {/if}
</DismissibleNotice>
