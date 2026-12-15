<script lang="ts" module>
  import type { FamilyNotice } from "./family-notice"

  export type { FamilyNotice }

  export interface FamilyOutcomeNoticeProps {
    ref?: HTMLDivElement | null | undefined
    notice: FamilyNotice
    onDismiss: () => void
  }
</script>

<script lang="ts">
  import { CircleCheck, TriangleAlert } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { useNoticeDwell } from "@/features/auth/use-notice-dwell.svelte.ts"
  import { Trans, useTranslation } from "@/i18n"

  import WrittenText from "../components/written-text.svelte"
  import { usePublishTimingKey } from "../publish-timing-key.svelte.ts"

  /**
   * A family write's outcome as a page notice: a confirmation that clears itself after a
   * dwell, or, when the family had gone, a warning that stays until dismissed. Focus comes
   * here when the form closes.
   */
  let {
    ref = $bindable(null),
    notice,
    onDismiss,
  }: FamilyOutcomeNoticeProps = $props()

  const translation = useTranslation()
  const timingKey = usePublishTimingKey()
  const done = $derived(notice.kind !== "gone")
  const dwell = useNoticeDwell(
    () => done,
    () => {
      onDismiss()
    },
  )
</script>

<DismissibleNotice
  bind:ref
  tabindex={-1}
  role={done ? "status" : "alert"}
  variant={done ? "success" : "warning"}
  Icon={done ? CircleCheck : TriangleAlert}
  {onDismiss}
  class="max-w-2xl outline-none focus-visible:focus-ring"
  {...dwell}
>
  <p>
    {#if notice.kind === "gone"}
      {translation.t("roadmaps.families.notice.gone")}
    {:else}
      {@const familyName = notice.name}
      <Trans
        i18nKey={notice.kind === "changedPublic"
          ? timingKey("roadmaps.families.notice.changedPublic")
          : `roadmaps.families.notice.${notice.kind}`}
      >
        {#snippet name()}
          <WrittenText written="en" text={familyName} />
        {/snippet}
      </Trans>
    {/if}
  </p>
</DismissibleNotice>
