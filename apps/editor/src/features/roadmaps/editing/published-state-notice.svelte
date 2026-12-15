<script lang="ts">
  import { CircleAlert, CircleCheck, Info } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import type { PublishProblem } from "@/domain/roadmap/published-state"
  import { useNoticeDwell } from "@/features/auth/use-notice-dwell.svelte.ts"
  import { Trans, useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import { useFailureMessages } from "../failure-messages"
  import { usePublishTimingKey } from "../publish-timing-key.svelte.ts"
  import type { PublishedStateOutcomeNotice } from "./use-published-state.svelte.ts"

  /** The notice's sentences that name the roadmap by its title. */
  type NamingKey =
    | `roadmaps.publishRoadmap.notice.${"savedAndPublished" | "published" | "unpublished"}${"" | "Api"}`
    | `roadmaps.publishRoadmap.notice.failed.${"publish" | "unpublish"}`

  interface PublishedStateNoticeProps {
    ref?: HTMLDivElement | null | undefined
    notice: PublishedStateOutcomeNotice
    /** The roadmap's title, as shown in the interface's language. */
    title: LocalisedText
    onDismiss: () => void
  }

  /** `#abc` as the six-digit colour it stands for, `#aabbcc`. */
  function sixDigits(colour: string): string {
    return colour.replace(/[0-9a-f]/gi, (digit) => digit + digit).toLowerCase()
  }

  /**
   * What publishing or unpublishing a roadmap came to, as a page notice (STY-035): a
   * confirmation clears itself after a dwell; a refusal names each problem to fix in the
   * spreadsheet (S4); a failure says why (S8), and both say pending edits are kept. It
   * shows at the foot, where focus comes as the dialog that asked closes (STY-052 D21).
   */
  let {
    ref = $bindable(null),
    notice,
    title: roadmapTitle,
    onDismiss,
  }: PublishedStateNoticeProps = $props()

  const translation = useTranslation()
  const failures = useFailureMessages()
  const timingKey = usePublishTimingKey()
  const confirmed = $derived(notice.kind === "set")
  const dwell = useNoticeDwell(
    () => confirmed,
    () => {
      onDismiss()
    },
  )
  const kept = $derived("kept" in notice && notice.kept)

  const variant = $derived(
    notice.kind === "set"
      ? ("success" as const)
      : notice.kind === "changed"
        ? ("info" as const)
        : ("destructive" as const),
  )
  const Icon = $derived(
    notice.kind === "set"
      ? CircleCheck
      : notice.kind === "changed"
        ? Info
        : CircleAlert,
  )
  const titleKey = $derived<NamingKey | null>(
    notice.kind === "unpublishable"
      ? "roadmaps.publishRoadmap.notice.failed.publish"
      : notice.kind === "failed"
        ? `roadmaps.publishRoadmap.notice.failed.${notice.published ? "publish" : "unpublish"}`
        : null,
  )
  const setLineKey = $derived<NamingKey | null>(
    notice.kind === "set"
      ? timingKey(
          notice.published
            ? notice.withChanges
              ? "roadmaps.publishRoadmap.notice.savedAndPublished"
              : "roadmaps.publishRoadmap.notice.published"
            : "roadmaps.publishRoadmap.notice.unpublished",
        )
      : null,
  )
</script>

{#snippet naming(key: NamingKey)}
  <Trans i18nKey={key}>
    {#snippet title()}
      <ContentText value={roadmapTitle} />
    {/snippet}
  </Trans>
{/snippet}

{#snippet noticeTitle()}
  {#if titleKey}
    {@render naming(titleKey)}
  {/if}
{/snippet}

{#snippet problemItem(problem: PublishProblem)}
  {@const key = "roadmaps.publishRoadmap.notice.refused.problems"}
  {#if problem.code === "items-missing"}
    {translation.t(`${key}.itemsMissing`, { location: problem.location })}
  {:else if problem.code === "items-field-missing"}
    {translation.t(
      problem.field === "title"
        ? `${key}.titleMissing`
        : `${key}.placementMissing`,
      { location: problem.location },
    )}
  {:else if problem.code === "short-colour"}
    {translation.t(`${key}.shortColour`, {
      colour: problem.colour,
      long: sixDigits(problem.colour),
    })}
  {:else}
    {@const problemTitle = problem.title}
    <Trans i18nKey={`${key}.idTaken`}>
      {#snippet title()}
        <ContentText value={problemTitle} />
      {/snippet}
    </Trans>
  {/if}
{/snippet}

<DismissibleNotice
  bind:ref
  tabindex={-1}
  role={confirmed || notice.kind === "changed" ? "status" : "alert"}
  {variant}
  {Icon}
  title={titleKey ? noticeTitle : undefined}
  {onDismiss}
  class="outline-none focus-visible:focus-ring"
  {...confirmed ? dwell : {}}
>
  <p>
    {#if setLineKey}
      {@render naming(setLineKey)}
    {:else if notice.kind === "changed"}
      {translation.t("roadmaps.publishRoadmap.notice.changed")}
    {:else if notice.kind === "unpublishable"}
      {translation.t("roadmaps.publishRoadmap.notice.refused.description")}
    {:else if notice.kind === "failed"}
      {failures.write("publish", notice.error)}
    {/if}
  </p>
  {#if notice.kind === "unpublishable"}
    <ul class="list-disc pl-5">
      {#each notice.problems as problem, i (i)}
        <li>{@render problemItem(problem)}</li>
      {/each}
    </ul>
  {/if}
  {#if kept}
    <p>{translation.t("roadmaps.publish.notice.kept")}</p>
  {/if}
</DismissibleNotice>
