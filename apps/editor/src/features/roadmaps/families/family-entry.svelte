<script lang="ts" module>
  import type { Family } from "@/domain/roadmap/family"
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  /** A family's Change button. */
  export interface FamilyChange {
    /** Its id, so focus can return to it. */
    id: string
    /** While another family write is under way. */
    disabled: boolean
    onClick: () => void
  }

  export interface FamilyEntryProps {
    family: Family
    /** Its roadmaps, in list order. */
    roadmaps: readonly Roadmap[]
    /** `null` for a member who may not change it (STY-133 S2). */
    change: FamilyChange | null
  }
</script>

<script lang="ts">
  import { EyeOff } from "@lucide/svelte"

  import { textLinkClasses } from "@/components/layout/text-link-classes"
  import { Badge } from "@/components/ui/badge"
  import { Button } from "@/components/ui/button"
  import { Trans, useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import RoadmapSwatch from "../components/roadmap-swatch.svelte"
  import WrittenText from "../components/written-text.svelte"
  import { useWorkspaceLinks } from "../navigation/workspace-links.svelte.ts"

  /** A family as listed (S1): its colour, names and roadmaps, and Change. */
  const { family, roadmaps, change }: FamilyEntryProps = $props()

  const translation = useTranslation()
  const links = useWorkspaceLinks()
</script>

<div class="flex items-stretch gap-3.5">
  <RoadmapSwatch colour={family.colour} />
  <div class="flex min-w-0 flex-1 flex-col gap-3">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-0.5">
        <h3 class="text-heading-s wrap-break-word">
          <WrittenText written="en" text={family.name.en} />
        </h3>
        <p class="text-body-xs text-muted-foreground">
          {#if family.name.cy === ""}
            {translation.t("roadmaps.families.noWelshName")}
          {:else}
            <Trans i18nKey="roadmaps.families.welshName">
              {#snippet name()}
                <WrittenText written="cy" text={family.name.cy} />
              {/snippet}
            </Trans>
          {/if}
        </p>
        <p class="text-body-xs text-muted-foreground">{family.colour}</p>
      </div>
      {#if change}
        <Button
          id={change.id}
          variant="secondary"
          size="sm"
          disabled={change.disabled}
          onclick={change.onClick}
        >
          {translation.t("roadmaps.families.change")}
          <span class="sr-only">{family.name.en}</span>
        </Button>
      {/if}
    </div>
    {#if roadmaps.length > 0}
      <ul class="flex flex-col gap-1.5">
        {#each roadmaps as roadmap (roadmap.id)}
          <li class="flex flex-wrap items-center gap-2">
            <a href={links.current.roadmap(roadmap.id)} class={textLinkClasses}>
              <ContentText value={roadmap.title} />
            </a>
            {#if !roadmap.published}
              <Badge variant="outline">
                <EyeOff data-icon="inline-start" aria-hidden="true" />
                {translation.t("roadmaps.notPublished")}
              </Badge>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="text-muted-foreground">
        {translation.t("roadmaps.families.noRoadmaps")}
      </p>
    {/if}
  </div>
</div>
