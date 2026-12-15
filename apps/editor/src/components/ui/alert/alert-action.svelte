<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type AlertActionProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: AlertActionProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="alert-action"
  class={cn("shrink-0 self-center max-sm:w-full max-sm:pl-7", className)}
  {...restProps}
>
  {@render children?.()}
</div>
