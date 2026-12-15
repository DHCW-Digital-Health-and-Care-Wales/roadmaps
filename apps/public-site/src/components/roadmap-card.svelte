<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right"
  import Layers from "@lucide/svelte/icons/layers"
  import Tag from "@lucide/svelte/icons/tag"
  import { srOnly, useLanguage, useStrings } from "../i18n"
  import { itemOrganisations } from "../lib/roadmap-helpers"
  import type { RoadmapItem } from "../lib/types"
  import ContentText from "./content-text.svelte"
  import DetailList from "./detail-list.svelte"
  import OrgPills from "./org-pills.svelte"
  import RichText from "./rich-text.svelte"
  import Sentence from "./sentence.svelte"

  /**
   * A single roadmap item. Shows the phase, title, description and outcome, then
   * a footer pinned to the bottom of the card (so footers line up across a grid
   * row) with the details, tags and the organisations it is for. Never shows a
   * date: the roadmap communicates priority and confidence, not committed dates.
   */
  interface Props {
    item: RoadmapItem
    headingLevel?: 3 | 4
  }

  const SPACE = " "

  const { item, headingLevel = 4 }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
  const headingTag = $derived(headingLevel === 3 ? "h3" : "h4")
  const tags = $derived(item.tags ?? [])
  // Each footer item has its own check below; keep this in step with them so a
  // card with none gets no empty footer.
  const hasFooter = $derived(
    item.details !== undefined ||
      tags.length > 0 ||
      item.organisations !== undefined,
  )
  const detailsSummary = $derived(
    strings.roadmap.detailsFor({
      title: language.localiseMarked(item.title),
      hidden: srOnly,
    }),
  )
</script>

<article
  data-filter-card=""
  class="flex flex-col rounded-card border border-border bg-surface p-5 shadow-xs"
>
  {#if item.phase}
    <p
      class="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-nhs-wales-blue"
    >
      <Layers aria-hidden="true" class="h-4 w-4 shrink-0" strokeWidth={2.25} />
      <ContentText value={item.phase} />
    </p>
  {/if}
  <svelte:element
    this={headingTag}
    data-filter-focus=""
    tabindex="-1"
    class="text-lg leading-snug font-bold text-heading"
  >
    <ContentText value={item.title} />
  </svelte:element>
  {#if item.description.en}
    <RichText
      value={item.description}
      class="mt-2 text-base leading-relaxed text-ink-900"
    />
  {/if}
  {#if item.outcome}
    <div class="mt-4 rounded-card bg-surface-subtle p-3">
      <p class="text-sm font-semibold text-heading">
        {strings.roadmap.outcome}
      </p>
      <RichText
        value={item.outcome}
        class="mt-1 text-base leading-relaxed text-ink-900"
      />
    </div>
  {/if}

  {#if hasFooter}
    <div class="mt-auto space-y-3 pt-4">
      {#if item.details}
        <!-- mb-0 overrides the margin space-y adds, so the 44px row sits
             evenly against the rule below it. -->
        <details class="group mb-0 border-t border-border">
          <summary
            class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-action underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden"
          >
            <span><Sentence parts={detailsSummary} /></span><ChevronRight
              aria-hidden="true"
              class="h-4 w-4 shrink-0 transition-transform group-open:rotate-90"
              strokeWidth={2.5}
            />
          </summary>
          <DetailList details={item.details} class="pb-3 text-base" />
        </details>
      {/if}

      {#if tags.length > 0}
        <p
          class="flex gap-1.5 border-t border-border pt-3 text-sm text-ink-700"
        >
          <Tag
            aria-hidden="true"
            class="mt-[3px] h-3.5 w-3.5 shrink-0 text-ink-500"
            strokeWidth={2.25}
          />
          <span>
            <span class="sr-only">
              {`${strings.roadmap.tags} `}
            </span>{#each tags as tag, i (tag.en)}<span>
                <span class="inline-block max-w-full">
                  <ContentText value={tag} />{#if i < tags.length - 1}<span
                      class="sr-only"
                    >
                      ,
                    </span><span aria-hidden="true" class="ml-1 text-ink-300">
                      •
                    </span>{/if}
                </span>{SPACE}
              </span>{/each}
          </span>
        </p>
      {/if}

      {#if item.organisations}
        <OrgPills
          organisations={itemOrganisations(item)}
          class="border-t border-border pt-3"
        />
      {/if}
    </div>
  {/if}
</article>
