<script lang="ts">
  import { CircleCheck } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import { useNoticeDwell } from "@/features/auth/use-notice-dwell.svelte.ts"
  import { Trans } from "@/i18n"

  import ContentText from "./content-text.svelte"

  interface AddedRoadmapNoticeProps {
    /** The roadmap's title, as shown in the interface's language. */
    title: LocalisedText
    /** Stable between renders: the dwell starts again when it changes. */
    onDismiss: () => void
  }

  /**
   * Says, on the page of a roadmap just added, that it was added and isn't published yet
   * (STY-041 S5): a confirmation, which clears itself after a dwell.
   */
  const { title: roadmapTitle, onDismiss }: AddedRoadmapNoticeProps = $props()

  const dwell = useNoticeDwell(
    () => true,
    () => {
      onDismiss()
    },
  )
</script>

<DismissibleNotice
  role="status"
  variant="success"
  Icon={CircleCheck}
  {onDismiss}
  class="max-w-2xl"
  {...dwell}
>
  <p>
    <Trans i18nKey="roadmaps.add.added">
      {#snippet title()}
        <ContentText value={roadmapTitle} />
      {/snippet}
    </Trans>
  </p>
</DismissibleNotice>
