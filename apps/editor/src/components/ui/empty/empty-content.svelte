<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type EmptyContentProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: EmptyContentProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="empty-content"
  class={cn(
    "flex w-full max-w-sm min-w-0 flex-col items-center gap-2.5 text-body-xs text-balance",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</div>
