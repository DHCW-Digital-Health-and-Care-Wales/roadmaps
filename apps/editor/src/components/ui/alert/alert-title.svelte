<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type AlertTitleProps = Omit<HTMLAttributes<HTMLElement>, "class"> & {
    as?: "div" | "h1" | "h2"
    class?: string | undefined
    ref?: HTMLElement | null
    children?: Snippet
  }

  let {
    as = "div",
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: AlertTitleProps = $props()
</script>

<!-- A heading (a notice that is a page's only content) is DHCW's callout heading. -->
<svelte:element
  this={as}
  bind:this={ref}
  data-slot="alert-title"
  class={cn(
    as === "div" ? "text-body-xs font-bold" : "text-heading-m",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</svelte:element>
