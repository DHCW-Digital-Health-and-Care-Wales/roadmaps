<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type AlertContentProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: AlertContentProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="alert-content"
  class={cn("min-w-0 flex-1", className)}
  {...restProps}
>
  {@render children?.()}
</div>
