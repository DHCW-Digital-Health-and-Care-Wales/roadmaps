<script lang="ts">
  import type { Snippet } from "svelte"

  import { cn } from "@/lib/utils"

  import { leftOutFocus } from "./left-out"
  import PageContainer from "./page-container.svelte"
  import {
    createMeasuredHeight,
    createScrolledPast,
    usePinnedInset,
    usePinning,
  } from "./pinning.svelte"

  export interface StickyHeaderProps {
    /**
     * The header, drawn slim while `stuck`: one set of controls, never a copy. Slim a
     * control by its props or classes, in place: moving it to another parent remounts it,
     * and focus on it is lost as the row sticks. A part it leaves out visually but keeps
     * reachable carries `LEFT_OUT` (`./left-out`) while stuck.
     */
    children: Snippet<[stuck: boolean]>
  }

  /**
   * A page's header that sticks to the top of the screen once it has scrolled wholly out
   * of view, as a band across the screen beside the shell's navigation, slimmed by its own
   * `children` (STY-052 D5). Its place in the page keeps the height it had there, so
   * nothing below it moves as it sticks or lets go. It never sticks where the viewport is
   * too short (`usePinning`), and while stuck its height keeps focus clear of it
   * (`usePinnedInset`). Focus reaching a part it leaves out lets it go, or passes it by
   * when tabbed into from before (`LEFT_OUT`).
   */
  const { children }: StickyHeaderProps = $props()

  const pinning = usePinning()
  let placeEl: HTMLDivElement | null = null
  const stuck = createScrolledPast(() => pinning.current)
  // Two heights of the one row: its place keeps the height the row had in the flow,
  // last measured before it stuck, while the inset follows the row's stuck height.
  const flowHeight = createMeasuredHeight(
    () => pinning.current && !stuck.current,
  )
  const stuckHeight = createMeasuredHeight(() => stuck.current)
  usePinnedInset(
    "top",
    () => stuckHeight.current,
    () => pinning.current,
  )

  const placeholderHeight = $derived(
    stuck.current && flowHeight.current !== undefined
      ? `${String(flowHeight.current)}px`
      : undefined,
  )
</script>

<div
  bind:this={placeEl}
  {@attach stuck.attach}
  style:height={placeholderHeight}
>
  <div
    {@attach flowHeight.attach}
    {@attach stuckHeight.attach}
    data-slot="sticky-header"
    data-stuck={stuck.current ? "" : undefined}
    onfocusin={(event) => {
      if (!stuck.current) return
      if (!(event.target instanceof Element)) return
      const from =
        event.relatedTarget instanceof Element ? event.relatedTarget : null
      const next = leftOutFocus(event.target, from, event.currentTarget)
      if (next === "release") {
        placeEl?.scrollIntoView({ block: "start" })
      } else {
        next?.focus()
      }
    }}
    class={cn(
      stuck.current &&
        "fixed top-0 right-0 left-(--navigation-width) z-40 border-b-4 border-border bg-background py-3",
    )}
  >
    <!-- In the page's flow its own container frames it already. -->
    <PageContainer class={cn(!stuck.current && "max-w-none px-0 md:px-0")}>
      {@render children(stuck.current)}
    </PageContainer>
  </div>
</div>
