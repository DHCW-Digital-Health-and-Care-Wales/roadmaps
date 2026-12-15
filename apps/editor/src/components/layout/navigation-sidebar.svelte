<script lang="ts">
  import { PanelLeftClose, PanelLeftOpen } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import NavigationLandmark from "./navigation-landmark.svelte"
  import NavigationResizeHandle from "./navigation-resize-handle.svelte"

  export interface NavigationSidebarProps {
    /** Folded to a rail of icons (STY-054 D5). */
    folded: boolean
    onFoldedChange: (folded: boolean) => void
    /** The open navigation's width in px, and what its edge asks for and settles on (STY-064). */
    width: number
    onResize: (width: number) => void
    onResizeEnd: (width: number) => void
    /** The search at the start of the top row, before the fold button (STY-061 S8). */
    search: Snippet
    /** Above the top row: whose workspace this is, in API mode (STY-109 Design 1A). */
    head?: Snippet | undefined
    children: Snippet
  }

  /**
   * DHCW's navy left-hand navigation on a desktop (STY-054 D2): as tall as the screen and
   * kept there as the page scrolls (D7), as wide as `--navigation-width`, which the bars
   * pinned to the screen start after. Its button folds it to a rail and opens it again,
   * showing Lucide's `panel-left-close` while open and `panel-left-open` while folded
   * (D10, D11); it is one button throughout, so focus stays on it. It ends the top row,
   * after the search, which stays in view as the list scrolls (STY-061 S8); folded, the
   * row stacks the search's spyglass above it (S9). Open, its right edge is the last stop
   * and drags its width (STY-064); the rail has none.
   */
  const {
    folded,
    onFoldedChange,
    width,
    onResize,
    onResizeEnd,
    search,
    head,
    children,
  }: NavigationSidebarProps = $props()

  const { t } = useTranslation()
</script>

<!--
  `z-41`: above the pinned bars' `z-40`, so the half of the edge outside the sidebar
  is not covered by a bar.
-->
<div
  data-slot="navigation-sidebar"
  class="sticky top-0 z-41 flex h-svh w-(--navigation-width) shrink-0 flex-col self-start border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
>
  {@render head?.()}
  <NavigationLandmark rail={folded}>
    {#snippet top()}
      {@render search()}
      <Button
        variant="header"
        size="icon"
        class={cn("shrink-0", folded ? "w-full" : "ms-auto")}
        onclick={() => {
          onFoldedChange(!folded)
        }}
      >
        {#if folded}
          <PanelLeftOpen aria-hidden="true" />
        {:else}
          <PanelLeftClose aria-hidden="true" />
        {/if}
        <span class="sr-only">
          {folded ? t("layout.navigation.unfold") : t("layout.navigation.fold")}
        </span>
      </Button>
    {/snippet}
    {@render children()}
  </NavigationLandmark>
  {#if !folded}
    <NavigationResizeHandle {width} {onResize} {onResizeEnd} />
  {/if}
</div>
