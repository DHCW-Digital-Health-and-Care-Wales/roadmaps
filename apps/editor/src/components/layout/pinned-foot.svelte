<script lang="ts">
  import type { Snippet } from "svelte"

  import { cn } from "@/lib/utils"

  import PageContainer from "./page-container.svelte"
  import {
    createMeasuredHeight,
    usePinnedInset,
    usePinning,
  } from "./pinning.svelte"

  /** Each slot counts as empty when it renders nothing: an empty wrapper still shows. */
  export interface PinnedFootProps {
    /** Notices, stacked above the bar: past the room they have, they scroll. */
    notices?: Snippet | undefined
    /** What stays in view whatever the notices above it. */
    bar?: Snippet | undefined
  }

  /** In the page's flow, the page's own container frames it already. */
  const inFlowClasses = "max-w-none px-0 md:px-0"

  /**
   * What a page keeps at the foot of the screen, as a band across it beside the shell's
   * navigation, from the page's top (STY-052 D10): it takes no room in the page's flow,
   * its height keeping focus clear of it and leaving room at the end of the page
   * (`usePinnedInset`). It never covers more than half the screen: the notices scroll
   * inside it, the bar always in view (D14). Bottom padding inside the scroll box (paired
   * with matching negative margin and scroll-padding, plus top scroll-padding for upward
   * focus scroll) keeps a focused notice's 3px `focus-ring` outline unclipped without
   * adding extra space (DEF-070). Where the viewport is too short (`usePinning`) it stays
   * where it is in the page's flow. With nothing in it, it shows nothing.
   */
  const { notices, bar }: PinnedFootProps = $props()

  const pinning = usePinning()
  const measuredHeight = createMeasuredHeight(() => pinning.current)
  usePinnedInset(
    "bottom",
    () => measuredHeight.current,
    () => pinning.current,
  )
</script>

<div
  {@attach measuredHeight.attach}
  data-slot="pinned-foot"
  data-pinned={pinning.current ? "" : undefined}
  class={cn(
    "flex flex-col border-t-4 border-status-info-border bg-background pb-3 [&:not(:has([data-slot=page-container]>*))]:hidden",
    pinning.current &&
      "fixed right-0 bottom-0 left-(--navigation-width) z-40 max-h-1/2",
  )}
>
  <div
    data-slot="pinned-notices"
    class={cn(
      "-mb-1.5 min-h-0 has-[>div:empty]:hidden",
      pinning.current && "scroll-pt-3 scroll-pb-1.5 overflow-y-auto",
    )}
  >
    <PageContainer
      class={cn(
        "flex flex-col gap-3 pt-3 pb-1.5",
        !pinning.current && inFlowClasses,
      )}
    >
      {@render notices?.()}
    </PageContainer>
  </div>
  <PageContainer
    class={cn("shrink-0 pt-3 empty:hidden", !pinning.current && inFlowClasses)}
  >
    {@render bar?.()}
  </PageContainer>
</div>
