<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type DialogFooterProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: DialogFooterProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="dialog-footer"
  class={cn(
    "flex flex-wrap gap-3 pinned:shrink-0 pinned:border-t pinned:border-border pinned:px-6 pinned:pt-4 pinned:pb-6",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</div>
