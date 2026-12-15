<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type AlertDialogFooterProps = Omit<
    HTMLAttributes<HTMLDivElement>,
    "class"
  > & {
    class?: string | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: AlertDialogFooterProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="alert-dialog-footer"
  class={cn("flex flex-wrap gap-3", className)}
  {...restProps}
>
  {@render children?.()}
</div>
