<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils;
  // text-body-xs for upstream's text-sm (no letter-spacing); a hovered link is --link-hover,
  // as --primary is a fill only; square corners, like DHCW's panels and the cards beside
  // it, for `rounded-xl` (DEF-007). `EmptyTitle`, which nothing uses, is left out (knip).
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type EmptyProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: EmptyProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="empty"
  class={cn(
    "flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-4 border-dashed p-6 text-center text-balance",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</div>
