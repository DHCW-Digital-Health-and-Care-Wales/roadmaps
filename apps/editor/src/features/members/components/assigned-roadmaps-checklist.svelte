<script lang="ts" module>
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  export interface AssignedRoadmapsChecklistProps {
    /** The tenant's roadmaps. */
    roadmaps: readonly Roadmap[]
    /** Whether a roadmap shows ticked. */
    isSelected: (roadmap: Roadmap) => boolean
    /** How many of `roadmaps` show ticked, whether a filter hides them or not. */
    selected: number
    onToggle: (roadmap: Roadmap, checked: boolean) => void
    /** The member's name, or `null` for the signed-in person's own. */
    name: string | null
    disabled: boolean
  }
</script>

<script lang="ts">
  import { Button } from "@/components/ui/button"
  import { Checkbox } from "@/components/ui/checkbox"
  import { Empty, EmptyDescription } from "@/components/ui/empty"
  import { Input } from "@/components/ui/input"
  import { Label } from "@/components/ui/label"
  import {
    groupRoadmaps,
    namesFamilies,
  } from "@/features/roadmaps/group-roadmaps"
  import { useContent } from "@/features/roadmaps/hooks/use-content.svelte.ts"
  import { useGroupName } from "@/features/roadmaps/hooks/use-group-name.svelte.ts"
  import {
    narrowGroups,
    searchKey,
  } from "@/features/roadmaps/navigation/narrow-roadmaps"
  import { useLanguage, useTranslation } from "@/i18n"

  /** From how many roadmaps the checklist filters and scrolls (STY-169 D9). */
  const FILTER_FROM = 8

  /**
   * The roadmaps a member leads, as checkboxes grouped by family as the roadmaps page
   * groups them (STY-169 D9, `1B2`): from eight roadmaps, with a filter above a bounded,
   * scrolling list (`1B4`), whose ticked roadmaps stay chosen while it hides them. A
   * tenant with no roadmaps says so.
   */
  const {
    roadmaps,
    isSelected,
    selected,
    onToggle,
    name,
    disabled,
  }: AssignedRoadmapsChecklistProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  const groupName = useGroupName()
  const content = useContent()
  const id = $props.id()

  let query = $state("")
  const groups = $derived(groupRoadmaps(roadmaps, language.current))
  const filters = $derived(roadmaps.length >= FILTER_FROM)
  const key = $derived(filters ? searchKey(query) : "")
  const shown = $derived(narrowGroups(groups, key, language.current))
  const shownCount = $derived(
    shown.reduce((count, group) => count + group.roadmaps.length, 0),
  )
  const named = $derived(namesFamilies(groups))
</script>

{#snippet roadmapChecks()}
  <div class="flex flex-col gap-4">
    {#each shown as group (group.key)}
      {@const family = groupName(group)}
      <fieldset {disabled} class="flex min-w-0 flex-col gap-2">
        {#if named}
          <legend
            lang={family.lang}
            class="mb-2 text-body-xs font-bold text-muted-foreground"
          >
            {family.text}
          </legend>
        {/if}
        {#each group.roadmaps as roadmap (roadmap.id)}
          {@const title = content(roadmap.title)}
          <label
            class="flex w-fit min-w-0 cursor-pointer items-start gap-2 wrap-anywhere"
          >
            <Checkbox
              size="sm"
              checked={isSelected(roadmap)}
              {disabled}
              onCheckedChange={(checked: boolean) => {
                onToggle(roadmap, checked)
              }}
            /><span lang={title.lang} class="min-w-0">{title.text}</span>
          </label>
        {/each}
      </fieldset>
    {/each}
  </div>
{/snippet}

<section aria-labelledby={`${id}-heading`} class="flex flex-col gap-3">
  <div class="flex flex-col gap-1">
    <h3 id={`${id}-heading`} class="font-bold">
      {translation.t("members.manage.roadmaps.heading", { selected })}
    </h3>
    {#if roadmaps.length > 0}
      <p class="text-body-xs text-muted-foreground">
        {name === null
          ? translation.t("members.manage.roadmaps.hintSelf")
          : translation.t("members.manage.roadmaps.hint", { name })}
      </p>
    {/if}
  </div>
  {#if roadmaps.length === 0}
    <Empty class="border border-solid p-4">
      <EmptyDescription>
        {translation.t("members.manage.roadmaps.none")}
      </EmptyDescription>
    </Empty>
  {:else if filters}
    <div class="flex flex-col gap-1.5">
      <div class="flex flex-wrap items-baseline justify-between gap-x-3">
        <Label for={`${id}-filter`}>
          {translation.t("members.manage.roadmaps.filter")}
        </Label>
        <span class="text-body-xs text-muted-foreground">
          {translation.t("members.manage.roadmaps.count", {
            count: roadmaps.length,
          })}
        </span>
      </div>
      <Input
        id={`${id}-filter`}
        type="search"
        autocomplete="off"
        bind:value={query}
      />
    </div>
    <p role="status" class="text-body-xs text-muted-foreground">
      {#if key !== ""}
        {translation.t("members.manage.roadmaps.showing", {
          shown: shownCount,
          total: roadmaps.length,
        })}
      {/if}
    </p>
    {#if shownCount === 0}
      <div class="flex flex-col items-start gap-2 border p-4">
        <p class="wrap-anywhere">
          {translation.t("members.manage.roadmaps.noMatch", {
            query: query.trim(),
          })}
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onclick={() => {
            query = ""
          }}
        >
          {translation.t("members.manage.roadmaps.clearFilter")}
        </Button>
      </div>
    {:else}
      <div class="max-h-72 overflow-y-auto border p-3">
        {@render roadmapChecks()}
      </div>
    {/if}
  {:else}
    {@render roadmapChecks()}
  {/if}
</section>
