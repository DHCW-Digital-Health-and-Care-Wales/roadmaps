<script lang="ts">
  import { Skeleton } from "@/components/ui/skeleton"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import CardGrid from "./card-grid.svelte"

  /** Varied widths, so the placeholder reads as names rather than a pattern. */
  const nameWidthClasses = [
    "w-3/5",
    "w-2/5",
    "w-1/2",
    "w-2/3",
    "w-1/3",
    "w-3/5",
  ]

  /** Placeholder cards shaped like the real cards, announced once as loading. */
  const translation = useTranslation()
</script>

<div role="status">
  <span class="sr-only">{translation.t("roadmaps.loading")}</span>
  <!-- Rows as even as the cards', so loading does not shift the layout. -->
  <CardGrid aria-hidden="true" evenRows>
    {#each nameWidthClasses as widthClasses, index (index)}
      <li
        class="flex min-h-18 items-stretch gap-3.5 border bg-card p-4 shadow-card-bar"
      >
        <Skeleton class="w-1.5 shrink-0 rounded-full" />
        <div class="flex flex-1 flex-col gap-2.5">
          <Skeleton class={cn("h-4", widthClasses)} />
          <Skeleton class="h-3 w-1/3" />
          <Skeleton class="h-3 w-full" />
          <Skeleton class="h-3 w-4/5" />
        </div>
      </li>
    {/each}
  </CardGrid>
</div>
