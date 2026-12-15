<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type EmptyDescriptionProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: EmptyDescriptionProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="empty-description"
  class={cn(
    "text-body-xs text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-link-hover",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</div>
