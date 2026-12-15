<script lang="ts">
  import { TriangleAlert } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { Button } from "@/components/ui/button"
  import type { ItemTarget } from "@/domain/roadmap/roadmap-changes"
  import { useTranslation } from "@/i18n"

  import type { PublishAction } from "./pending-changes-store"
  import RemovedItems from "./removed-items.svelte"

  interface RefusalNoticeProps {
    ref?: HTMLDivElement | null | undefined
    action: PublishAction
    /** Whether a field or order someone else changed is still to decide. */
    deciding: boolean
    /** The edited items that are gone, as loaded. */
    removed: readonly ItemTarget[]
    /** Whether any change is still pending. */
    hasPendingChanges: boolean
    /** Opens the review. Null after edit access is lost, so the notice can be dismissed. */
    onReview: (() => void) | null
    onDismiss: () => void
  }

  /**
   * A publish someone else's changes stopped (STY-026), as a notice at the foot (STY-052
   * D14). Nothing was written. While a field or order is still to decide, "Review the
   * changes" opens a dialog (D12). Losing edit access replaces that action with
   * Dismiss (STY-181). Once every decision is made, the notice names what was lost
   * with removed items until dismissed (D17, D23).
   */
  let {
    ref = $bindable(null),
    action,
    deciding,
    removed,
    hasPendingChanges,
    onReview,
    onDismiss,
  }: RefusalNoticeProps = $props()

  const translation = useTranslation()
  const showReviewAction = $derived(deciding && onReview !== null)
</script>

{#snippet reviewAction()}
  {#if onReview}
    <Button size="sm" variant="secondary" onclick={onReview}>
      {translation.t("roadmaps.publish.notice.refused.review")}
    </Button>
  {/if}
{/snippet}

<DismissibleNotice
  bind:ref
  tabindex={-1}
  role="alert"
  variant="warning"
  Icon={TriangleAlert}
  title={translation.t(
    deciding
      ? "roadmaps.publish.notice.refused.title"
      : "roadmaps.publish.notice.refused.partialTitle",
  )}
  action={showReviewAction ? reviewAction : undefined}
  onDismiss={showReviewAction ? undefined : onDismiss}
  class="outline-none focus-visible:focus-ring"
>
  <p>{translation.t(`roadmaps.publish.notice.refused.nothing.${action}`)}</p>
  {#if !deciding}
    <RemovedItems {removed} {hasPendingChanges} />
  {/if}
</DismissibleNotice>
