<script lang="ts">
  import { useStrings } from "../i18n"
  import type { Category } from "../lib/content"
  import {
    categoryDescription,
    categorySectionId,
    type CategoryTile,
  } from "../lib/roadmap-helpers"
  import CategoryIcon from "./category-icon.svelte"
  import CategoryName from "./category-name.svelte"

  const NAV_ID = "categories"
  const tileClass =
    "flex h-full gap-3.5 rounded-card border border-border bg-surface px-5 py-4 text-ink-900 no-underline"

  /**
   * Jump links to each category's section, with the number of matches. A
   * category with no matches has no section, so its tile is not a link.
   * Nothing is shown if there are no tiles.
   */
  interface Props {
    tiles: readonly CategoryTile[]
  }

  const { tiles }: Props = $props()
  const strings = useStrings()
</script>

{#snippet tileContent(
  category: Category,
  count: number,
  description: string | null,
)}
  <CategoryIcon {category} size="small" />
  <span>
    <span
      class="block text-lg font-bold text-heading {count
        ? 'group-hover:underline'
        : ''}"
    >
      <CategoryName {category} />
    </span>{#if description}<span class="mt-0.5 block text-sm text-ink-700">
        {description}
      </span>{/if}<span class="mt-1.5 block text-sm text-ink-700">
      {strings.landing.roadmapCount(count)}
    </span>
  </span>
{/snippet}

{#if tiles.length > 0}
  <nav id={NAV_ID} aria-labelledby={`${NAV_ID}-heading`} class="mt-8">
    <h2 id={`${NAV_ID}-heading`} class="sr-only">
      {strings.landing.browseCategories}
    </h2>
    <ul class="card-gap grid sm:grid-cols-2 lg:grid-cols-3">
      {#each tiles as { category, count } (category.key)}
        {@const description = categoryDescription(category, strings)}
        <li>
          {#if count}
            <a
              href={`#${categorySectionId(category)}`}
              class="group {tileClass} transition-shadow hover:border-border-strong hover:shadow-md"
            >
              {@render tileContent(category, count, description)}
            </a>
          {:else}
            <div class="{tileClass} bg-surface-subtle">
              {@render tileContent(category, count, description)}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </nav>
{/if}
