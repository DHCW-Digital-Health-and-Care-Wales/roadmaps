<script lang="ts">
  import type { ItemTarget } from "@/domain/roadmap/roadmap-changes"
  import { Trans, useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"

  interface RemovedItemsProps {
    /** The edited items that are gone, as loaded. */
    removed: readonly ItemTarget[]
    /** Whether any change is still pending, which is then said to be kept. */
    hasPendingChanges: boolean
  }

  /** Each removed item whose changes couldn't be kept, then that the others are. */
  const { removed, hasPendingChanges }: RemovedItemsProps = $props()

  const translation = useTranslation()
</script>

{#each removed as { item, position } (item.id ?? `at-${String(position)}`)}
  <p>
    <Trans i18nKey="roadmaps.publish.notice.refused.removed">
      {#snippet title()}
        <ContentText value={item.title} />
      {/snippet}
    </Trans>
  </p>
{/each}
{#if removed.length > 0 && hasPendingChanges}
  <p>{translation.t("roadmaps.publish.notice.refused.otherKept")}</p>
{/if}
