<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type AlertDialogHeaderProps = Omit<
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
  }: AlertDialogHeaderProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="alert-dialog-header"
  class={cn("flex flex-col gap-2 text-left", className)}
  {...restProps}
>
  {@render children?.()}
</div>
