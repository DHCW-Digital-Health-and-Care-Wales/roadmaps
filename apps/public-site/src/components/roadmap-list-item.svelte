<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down"
  import { useStrings } from "../i18n"
  import { isExpandable, itemOrganisations } from "../lib/roadmap-helpers"
  import type { RoadmapItem } from "../lib/types"
  import ContentText from "./content-text.svelte"
  import DetailList from "./detail-list.svelte"
  import OrgPills from "./org-pills.svelte"
  import RichText from "./rich-text.svelte"

  /**
   * One row in the list view. The title opens the outcome and details when the
   * item has either; otherwise it is a plain heading. Organisation pills filter
   * the page.
   */
  interface Props {
    item: RoadmapItem
    open: boolean
    onToggle: () => void
  }

  const { item, open, onToggle }: Props = $props()
  const strings = useStrings()
  const panelId = $props.id()
  const expandable = $derived(isExpandable(item))
</script>

{#snippet title()}
  <span class="text-lg font-bold"><ContentText value={item.title} /></span>
{/snippet}

<li data-filter-card="" class="border-b border-border py-4">
  <h3 data-filter-focus="" tabindex="-1" class="text-heading">
    {#if expandable}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onclick={onToggle}
        class="group flex w-full items-start justify-between gap-4 text-left text-action"
      >
        <span class="underline-offset-4 group-hover:underline">
          {@render title()}
        </span>
        <ChevronDown
          aria-hidden="true"
          class="mt-1 h-5 w-5 shrink-0 transition-transform {open
            ? 'rotate-180'
            : ''}"
          strokeWidth={2.5}
        />
      </button>
    {:else}
      {@render title()}
    {/if}
  </h3>

  {#if item.description.en}
    <RichText
      value={item.description}
      class="mt-1 leading-relaxed text-ink-700"
    />
  {/if}

  {#if expandable}
    <div
      id={panelId}
      hidden={!open}
      class="mt-3 space-y-3 leading-relaxed text-ink-900"
    >
      {#if item.outcome}
        <div>
          <p class="font-bold">{strings.roadmap.outcome}</p>
          <RichText value={item.outcome} class="mt-1" />
        </div>
      {/if}
      {#if item.details}
        <div>
          <p class="font-bold">{strings.roadmap.details}</p>
          <DetailList details={item.details} class="mt-1" />
        </div>
      {/if}
    </div>
  {/if}

  {#if item.phase ?? item.tags}
    <p class="mt-2 flex flex-wrap gap-1.5 text-xs">
      {#if item.phase}
        <span
          class="rounded-sm border border-nhs-wales-blue px-2 py-0.5 font-bold text-nhs-wales-blue"
        >
          <ContentText value={item.phase} />
        </span>
      {/if}
      {#if item.tags}
        {#each item.tags as tag (tag.en)}
          <span
            class="rounded-sm bg-surface-muted px-2 py-0.5 font-medium text-ink-700"
          >
            <ContentText value={tag} />
          </span>
        {/each}
      {/if}
    </p>
  {/if}

  {#if item.organisations}
    <OrgPills organisations={itemOrganisations(item)} class="mt-2" />
  {/if}
</li>
