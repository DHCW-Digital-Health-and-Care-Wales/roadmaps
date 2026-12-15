<script lang="ts">
  import ArrowRight from "@lucide/svelte/icons/arrow-right"
  import BuildingComplex from "@lucide/svelte/icons/building-complex"
  import { slot, useLanguage, useStrings } from "../i18n"
  import {
    countItems,
    filterItems,
    formatDate,
    roadmapSummary,
  } from "../lib/roadmap-helpers"
  import { resolvePath } from "../lib/router.svelte"
  import { HORIZON_IDS, type OrgFilter, type Roadmap } from "../lib/types"
  import ContentText from "./content-text.svelte"
  import FamilyLabel from "./family-label.svelte"
  import Sentence from "./sentence.svelte"

  /**
   * A landing page card linking to a roadmap. While filtered, it says how many
   * items are for the organisation and counts only those.
   */
  interface Props {
    roadmap: Roadmap
    filter: OrgFilter
  }

  const { roadmap, filter }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
  const href = $derived(resolvePath(language.lang, roadmap.slug, filter))
  const meta = $derived(roadmap.meta)
  const summary = $derived(roadmapSummary(meta))
  const headingId = $derived(`product-${roadmap.slug}`)
  const updatedSentence = $derived(
    strings.landing.updated({ date: slot(updatedDate) }),
  )
  const filteredItemsSentence = $derived(
    filter.org
      ? strings.landing.itemsFor({
          organisation: language.localiseMarked(filter.org.shortName),
        })
      : null,
  )
</script>

{#snippet updatedDate()}
  <time datetime={meta.lastUpdated}>
    {formatDate(meta.lastUpdated, strings)}
  </time>
{/snippet}

<li
  data-filter-card=""
  class="card-focus-ring group relative flex flex-col overflow-hidden rounded-card border border-border bg-surface shadow-xs transition-shadow hover:shadow-md"
>
  <div
    aria-hidden="true"
    class="h-1.5"
    style:background-color={meta.colour}
  ></div>
  <div class="flex flex-1 flex-col p-6">
    <!-- overflow-hidden clips the dot if the date wraps to the start of a
         line, so it only shows between the status and the date. -->
    <div
      class="flex flex-wrap items-center gap-x-3 gap-y-1 overflow-hidden text-xs text-ink-700"
    >
      {#if meta.statusLabel.en}
        <span><ContentText value={meta.statusLabel} /></span>
      {/if}
      {#if meta.lastUpdated}
        <span class="relative">
          {#if meta.statusLabel.en}<span
              aria-hidden="true"
              class="absolute -left-1.5 -translate-x-1/2 text-ink-500"
            >
              ·
            </span>{/if}<Sentence parts={updatedSentence} />
        </span>
      {/if}
    </div>

    {#if meta.family.en}
      <!-- The swatch matches the colour band, linking a family across categories. -->
      <FamilyLabel {meta} class="mt-3" />
    {/if}
    <h3
      id={headingId}
      class="{meta.family.en ? 'mt-1' : 'mt-3'} text-xl font-bold text-heading"
    >
      <a
        data-filter-focus=""
        {href}
        class="after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:shadow-none focus-visible:outline-hidden"
      >
        <ContentText value={meta.title} />
      </a>
    </h3>

    <p class="mt-3 line-clamp-4 leading-relaxed text-ink-900">
      {#if summary}
        <ContentText value={summary} />
      {:else}
        {strings.roadmap.intro}
      {/if}
    </p>

    <!-- mt-auto pins the counts and link to the bottom, so they line up across a row. -->
    <div class="mt-auto pt-5">
      {#if filteredItemsSentence !== null}
        <p class="mb-3 flex items-center gap-1.5 text-sm text-ink-700">
          <BuildingComplex aria-hidden="true" class="h-4 w-4 shrink-0" />
          <span>
            <strong class="font-semibold text-heading">
              {strings.landing.countOf(countItems(roadmap, filter))}
            </strong>
            <Sentence parts={filteredItemsSentence} />
          </span>
        </p>
      {/if}
      <ul class="flex flex-wrap gap-y-1 text-base">
        {#each HORIZON_IDS as id, i (id)}
          <li class="flex items-baseline gap-1">
            <span class="font-semibold text-heading">
              {filterItems(roadmap.items[id], filter).length}
            </span><span class="text-ink-700">
              {strings.horizons[id].label}
            </span>{#if i < HORIZON_IDS.length - 1}<span
                aria-hidden="true"
                class="mx-2 text-ink-500"
              >
                ·
              </span>{/if}
          </li>
        {/each}
      </ul>
    </div>

    <p
      aria-hidden="true"
      class="inline-flex items-center gap-1 pt-6 font-medium text-action"
    >
      {strings.landing.viewRoadmap}
      <ArrowRight
        class="h-4 w-4 transition-transform group-hover:translate-x-1"
      />
    </p>
  </div>
</li>
