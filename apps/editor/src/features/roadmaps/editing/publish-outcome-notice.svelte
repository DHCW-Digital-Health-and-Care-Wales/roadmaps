<script lang="ts">
  import { CircleAlert, CircleCheck, TriangleAlert } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { useNoticeDwell } from "@/features/auth/use-notice-dwell.svelte.ts"
  import { Trans, useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import { useFailureMessages } from "../failure-messages"
  import { usePublishTimingKey } from "../publish-timing-key.svelte.ts"
  import type { PublishNotice } from "./pending-changes-store"
  import type { UnlistedNames } from "./unlisted-names"

  interface PublishOutcomeNoticeProps {
    ref?: HTMLDivElement | null | undefined
    /** A refused publish is `RefusalNotice`'s. */
    notice: Exclude<PublishNotice, { kind: "refused" }>
    onDismiss: () => void
  }

  /**
   * A publish's outcome as a page notice: a confirmation clears itself after a dwell; a
   * failure, or a refusal of choices no longer listed, each named as a conflict's refusal
   * warns (STY-149 S3), interrupts and stays until dismissed or the next attempt, saying
   * the changes are kept. It shows at the foot, where Publish was pressed (STY-052 D14),
   * and focus comes here when the publish dialog closes.
   */
  let {
    ref = $bindable(null),
    notice,
    onDismiss,
  }: PublishOutcomeNoticeProps = $props()

  const translation = useTranslation()
  const failures = useFailureMessages()
  const timingKey = usePublishTimingKey()
  const published = $derived(notice.kind === "published")
  const dwell = useNoticeDwell(
    () => published,
    () => {
      onDismiss()
    },
  )

  const variant = $derived(
    notice.kind === "published"
      ? ("success" as const)
      : notice.kind === "not-listed"
        ? ("warning" as const)
        : ("destructive" as const),
  )
  const Icon = $derived(
    notice.kind === "published"
      ? CircleCheck
      : notice.kind === "not-listed"
        ? TriangleAlert
        : CircleAlert,
  )
  const title = $derived(
    notice.kind === "published"
      ? undefined
      : notice.kind === "not-listed"
        ? translation.t("roadmaps.publish.notice.notListed.title")
        : translation.t(`roadmaps.publish.notice.failed.${notice.action}`),
  )
</script>

{#snippet unlistedLine(unlisted: UnlistedNames)}
  <Trans
    i18nKey={`roadmaps.publish.notice.notListed.${unlisted.list}`}
    count={unlisted.names.length}
  >
    {#snippet names()}
      {#each unlisted.names as name, index (`${name.en}\u0000${name.cy}`)}{index >
        0
          ? ", "
          : ""}<ContentText value={name} />{/each}
    {/snippet}
  </Trans>
{/snippet}

<DismissibleNotice
  bind:ref
  tabindex={-1}
  role={published ? "status" : "alert"}
  {variant}
  {Icon}
  {title}
  {onDismiss}
  class="outline-none focus-visible:focus-ring"
  {...dwell}
>
  {#if notice.kind === "published"}
    <p>
      {translation.t(
        notice.action === "publish"
          ? timingKey("roadmaps.publish.notice.published")
          : "roadmaps.publish.notice.saved",
      )}
    </p>
  {:else if notice.kind === "not-listed"}
    {#each notice.unlisted as unlisted (unlisted.list)}
      <p>{@render unlistedLine(unlisted)}</p>
    {/each}
    <p>
      {translation.t(
        `roadmaps.publish.notice.notListed.change.${notice.action}`,
      )}
    </p>
    <p>{translation.t("roadmaps.publish.notice.kept")}</p>
  {:else}
    <p>{failures.write("publish", notice.error)}</p>
    <p>{translation.t("roadmaps.publish.notice.kept")}</p>
  {/if}
</DismissibleNotice>
