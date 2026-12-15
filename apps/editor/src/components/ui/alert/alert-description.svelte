<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type AlertDescriptionProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: AlertDescriptionProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="alert-description"
  class={cn(
    "text-body-xs text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_p:not(:last-child)]:mb-4",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</div>
