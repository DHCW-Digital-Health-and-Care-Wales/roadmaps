<script lang="ts" module>
  import type { Category } from "@/domain/roadmap/category"

  export interface CategoriesSectionProps {
    categories: readonly Category[] | null
  }
</script>

<script lang="ts">
  import { useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"

  /** The categories in list order, read-only (S1): they can't be changed here yet. */
  const { categories }: CategoriesSectionProps = $props()

  const translation = useTranslation()
</script>

<section aria-labelledby="categories-heading" class="flex flex-col gap-4">
  <div class="flex flex-col gap-1.5">
    <h2 id="categories-heading" class="text-heading-l">
      {translation.t("roadmaps.families.categories.heading")}
    </h2>
    <p class="text-muted-foreground">
      {translation.t("roadmaps.families.categories.description")}
    </p>
  </div>
  {#if categories && categories.length > 0}
    <ul class="flex list-disc flex-col gap-1.5 pl-5">
      {#each categories as category (category.id)}
        <li>
          <ContentText value={category.name} />
        </li>
      {/each}
    </ul>
  {:else}
    <p>{translation.t("roadmaps.families.categories.none")}</p>
  {/if}
</section>
