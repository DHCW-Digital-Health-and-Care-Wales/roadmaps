<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  /**
   * DHCW's wide container (`nhsw-fluid-container` in a 1200px page): at most 1200px, with 16px
   * margins on a phone and 40px from desktop. The header, banner, footer and every page sit
   * in one so their left edges line up.
   */
  type PageContainerProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: PageContainerProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="page-container"
  class={cn("mx-auto w-full max-w-300 px-4 md:px-10", className)}
  {...restProps}
>
  {@render children?.()}
</div>
