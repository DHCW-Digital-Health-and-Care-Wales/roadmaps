<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type EmptyHeaderProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: EmptyHeaderProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="empty-header"
  class={cn("flex max-w-sm flex-col items-center gap-2", className)}
  {...restProps}
>
  {@render children?.()}
</div>
