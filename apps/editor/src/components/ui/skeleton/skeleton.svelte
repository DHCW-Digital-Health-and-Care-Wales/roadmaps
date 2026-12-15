<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils; 4px corners
  // (`rounded-lg`, DHCW's radius) for upstream's `rounded-md`.
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type SkeletonProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: SkeletonProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="skeleton"
  class={cn("animate-pulse rounded-lg bg-muted", className)}
  {...restProps}
>
  {@render children?.()}
</div>
