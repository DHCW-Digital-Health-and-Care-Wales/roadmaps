<script lang="ts">
  import { useStrings } from "../i18n"
  import {
    categoryDescription,
    categorySectionId,
    type CategoryGroup,
  } from "../lib/roadmap-helpers"
  import type { OrgFilter } from "../lib/types"
  import CategoryIcon from "./category-icon.svelte"
  import CategoryName from "./category-name.svelte"
  import ProductCard from "./product-card.svelte"

  /** One category's heading and roadmap cards. */
  interface Props {
    group: CategoryGroup
    filter: OrgFilter
  }

  const { group, filter }: Props = $props()
  const strings = useStrings()
  const id = $derived(categorySectionId(group.category))
  // Not derived from the key, which could then name another category's section.
  const headingId = $props.id()
  const description = $derived(categoryDescription(group.category, strings))
</script>

<section {id} aria-labelledby={headingId} class="scroll-mt-(--block-gap)">
  <div class="flex items-center gap-3.5">
    <CategoryIcon category={group.category} size="large" />
    <div>
      <h2 id={headingId} class="text-2xl font-bold text-heading">
        <CategoryName category={group.category} />
      </h2>
      {#if description}
        <p class="mt-0.5 text-ink-700">{description}</p>
      {/if}
    </div>
  </div>
  <ul class="card-gap mt-6 grid sm:grid-cols-2 lg:grid-cols-3">
    {#each group.roadmaps as roadmap (roadmap.slug)}
      <ProductCard {roadmap} {filter} />
    {/each}
  </ul>
</section>
