<script lang="ts">
  // What a dialog is for: the part that scrolls once the header and footer are pinned.
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type DialogBodyProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: DialogBodyProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="dialog-body"
  class={cn(
    "flex flex-col gap-4 pinned:min-h-0 pinned:grow pinned:overflow-y-auto pinned:px-6 pinned:py-4",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</div>
