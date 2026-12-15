<script lang="ts">
  import { SvelteSet } from "svelte/reactivity"
  import { useStrings } from "../i18n"
  import {
    countInParentheses,
    isExpandable,
    placementHeading,
    placementHeadingId,
    roadmapGroups,
    showsPlacement,
  } from "../lib/roadmap-helpers"
  import type { OrgFilter, Roadmap } from "../lib/types"
  import EmptyItems from "./empty-items.svelte"
  import RoadmapListItem from "./roadmap-list-item.svelte"

  const linkButton =
    "text-action underline underline-offset-4 hover:decoration-2"
  const SPACE = " "

  /**
   * The roadmap as a compact, text-first list: counts at a glance, then each
   * section and horizon as rows that open to show the outcome and details.
   * Shown instead of the cards with `?view=list`.
   */
  interface Props {
    roadmap: Roadmap
    filter: OrgFilter
  }

  const { roadmap, filter }: Props = $props()
  const strings = useStrings()
  const open = new SvelteSet<string>()

  const groups = $derived(
    roadmapGroups(roadmap, filter).filter((g) => showsPlacement(g.id, g.total)),
  )
  // Keyed by the place in the unfiltered list, so rows stay open while filtering.
  const keyOf = (id: string, index: number) => `${id}-${String(index)}`
  const expandable = $derived(
    groups.flatMap((g) =>
      g.items.flatMap(({ item, index }) =>
        isExpandable(item) ? [keyOf(g.id, index)] : [],
      ),
    ),
  )

  function toggle(key: string) {
    if (!open.delete(key)) open.add(key)
  }

  function openAll() {
    for (const key of expandable) {
      open.add(key)
    }
  }

  function closeAll() {
    open.clear()
  }
</script>

<div
  id="roadmap"
  class="page-section scroll-mt-28 bg-surface short:scroll-mt-0"
>
  <div class="mx-auto max-w-content">
    <div class="max-w-3xl">
      <nav aria-label={strings.roadmap.atAGlance}>
        <ul
          class="grid grid-cols-2 gap-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none"
        >
          {#each groups.filter((g) => g.glance) as g (g.id)}
            <li>
              <a
                href={`#${placementHeadingId(g.id)}`}
                class="block h-full rounded-card border border-border px-4 py-3 text-ink-900 hover:border-action"
              >
                <span
                  class="block text-3xl leading-tight font-bold text-heading"
                >
                  {g.items.length}{#if g.items.length < g.total}<span
                      class="text-base font-normal text-ink-700"
                    >
                      {` ${strings.roadmap.ofTotal({ total: g.total })}`}
                    </span>{/if}
                </span><span class="text-sm text-ink-700">
                  {placementHeading(g.id, strings)}
                </span>
              </a>
            </li>
          {/each}
        </ul>
      </nav>

      {#if expandable.length > 0}
        <div class="mt-6 flex gap-4 text-sm">
          <button type="button" class={linkButton} onclick={openAll}>
            {strings.roadmap.openAll}
          </button>
          <button type="button" class={linkButton} onclick={closeAll}>
            {strings.roadmap.closeAll}
          </button>
        </div>
      {/if}

      {#each groups as g (g.id)}
        <section
          aria-labelledby={placementHeadingId(g.id)}
          class="mt-10 scroll-mt-28 short:scroll-mt-0"
        >
          <h2
            id={placementHeadingId(g.id)}
            class="border-b-2 border-heading pb-2 text-2xl font-bold text-heading"
          >
            {placementHeading(g.id, strings)}{#if filter.org}{SPACE}<span
                class="text-lg font-normal text-ink-700"
              >
                {countInParentheses(
                  { shown: g.items.length, total: g.total },
                  strings,
                )}
              </span>{/if}
          </h2>
          {#if g.items.length > 0}
            <ul>
              {#each g.items as { item, index } (keyOf(g.id, index))}
                {@const key = keyOf(g.id, index)}
                <RoadmapListItem
                  {item}
                  open={open.has(key)}
                  onToggle={() => {
                    toggle(key)
                  }}
                />
              {/each}
            </ul>
          {:else}
            <EmptyItems
              {filter}
              total={g.total}
              headingId={placementHeadingId(g.id)}
              class="py-4"
            />
          {/if}
        </section>
      {/each}
    </div>
  </div>
</div>
