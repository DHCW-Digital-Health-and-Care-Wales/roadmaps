<script lang="ts">
  import type { Snippet } from "svelte"
  import {
    slot,
    useLanguage,
    useStrings,
    type Sentence,
    type SentencePart,
  } from "../i18n"
  import { formatDate } from "../lib/roadmap-helpers"
  import { resolvePath } from "../lib/router.svelte"
  import type { OrgFilter, RoadmapMeta } from "../lib/types"
  import BackLink from "./back-link.svelte"
  import ContentText from "./content-text.svelte"
  import FamilyLabel from "./family-label.svelte"
  import SentenceView from "./sentence.svelte"

  /**
   * Title section, rendered as the page's primary heading. A link back to all
   * roadmaps sits on the left of the top row and `controls` (the organisation
   * filter) on the right, in a column of its own from `xl`; the back link keeps
   * the organisation filter. Below them come the title, with the family as a
   * caption inside the h1, then the status, "last updated" date and product
   * lead, each shown only if set: stacked on small screens, on one line with
   * dots between from `sm`. The roadmap's "Our vision" follows, or the generic
   * intro if it has none, then `children`. A 4px edge in the roadmap's colour
   * closes the section; the colour is decorative and never used for text.
   */
  interface Props {
    meta: RoadmapMeta
    filter: OrgFilter
    controls?: Snippet | undefined
    children?: Snippet | undefined
  }

  const SPACE = " "

  const { meta, filter, controls, children }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
  const back = $derived(resolvePath(language.lang, null, filter))

  const metaItems = $derived.by(() => {
    const items: { key: string; parts: SentencePart | Sentence }[] = []
    if (meta.statusLabel.en) {
      items.push({
        key: "status",
        parts: strings.roadmap.status({
          status: language.localiseMarked(meta.statusLabel),
        }),
      })
    }
    if (meta.lastUpdated) {
      items.push({
        key: "updated",
        parts: strings.roadmap.lastUpdated({
          date: slot(updatedDate),
        }),
      })
    }
    if (meta.productLead) {
      items.push({
        key: "lead",
        parts: strings.roadmap.productLead({ name: meta.productLead }),
      })
    }
    return items
  })
</script>

{#snippet updatedDate()}
  <time datetime={meta.lastUpdated}>
    {formatDate(meta.lastUpdated, strings)}
  </time>
{/snippet}

<section
  id="about"
  aria-labelledby="roadmap-title"
  class="page-intro scroll-mt-28 border-b-4 short:scroll-mt-0"
  style:border-bottom-color={meta.colour}
>
  <!-- From xl the filter gets its own column, so opening it doesn't push the
       title down. The column has a fixed width so the text doesn't reflow,
       and the 1fr row takes any extra height when the panel is taller. -->
  <div
    class="mx-auto max-w-content xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:grid-rows-[auto_1fr] xl:gap-x-12"
  >
    <!-- Below xl the back link floats left, so the filter link sits beside
         it and its panel opens underneath at full width without moving
         the link. -->
    <div class="flow-root xl:contents">
      <BackLink
        href={back}
        class="float-left mr-8 xl:col-start-1 xl:row-start-1 xl:justify-self-start"
      >
        {strings.roadmap.allRoadmaps}
      </BackLink>
      {#if controls}
        <div class="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          {@render controls()}
        </div>
      {/if}
    </div>

    <div class="xl:col-start-1 xl:row-start-2">
      <h1
        id="roadmap-title"
        tabindex="-1"
        class="mt-6 text-3xl font-bold text-heading sm:text-4xl"
      >
        {#if meta.family.en}<FamilyLabel {meta} as="span" class="mb-1">
            <!-- Not sr-only: its absolute position adds a space before the colon in the name. --><span
              class="[clip-path:inset(50%)]"
            >
              :
            </span>
          </FamilyLabel>{SPACE}{/if}<ContentText value={meta.title} />
      </h1>

      {#if metaItems.length > 0}
        <!-- Stacked on small screens. From sm it's one line, where
             overflow-hidden clips a separator if its item wraps to the start
             of a line, so dots only show between items. -->
        <p
          class="mt-3 flex flex-col items-start gap-x-6 gap-y-2 overflow-hidden text-sm text-ink-700 sm:flex-row sm:flex-wrap sm:items-center"
        >
          {#each metaItems as item, index (item.key)}<span class="relative">
              {#if index > 0}<span
                  aria-hidden="true"
                  class="absolute -left-3 hidden -translate-x-1/2 text-ink-500 sm:inline"
                >
                  ·
                </span>{/if}<SentenceView parts={item.parts} />
            </span>{/each}
        </p>
      {/if}

      {#if meta.vision.en}
        <div id="vision" class="mt-8 max-w-3xl">
          <h2 class="text-2xl font-bold text-heading">
            {strings.roadmap.vision}
          </h2>
          <p
            class="mt-4 text-lg leading-relaxed whitespace-pre-line text-ink-900"
          >
            <ContentText value={meta.vision} />
          </p>
        </div>
      {:else}
        <p class="mt-6 max-w-3xl text-lg leading-relaxed text-ink-900">
          {strings.roadmap.intro}
        </p>
      {/if}
      {#if children}{@render children()}{/if}
    </div>
  </div>
</section>
