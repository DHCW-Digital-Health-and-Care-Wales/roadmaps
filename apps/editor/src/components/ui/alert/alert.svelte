<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  import { alertVariants, type AlertVariant } from "./alert-variants"

  type AlertProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    variant?: AlertVariant | undefined
    ref?: HTMLDivElement | null
    children?: Snippet
  }

  let {
    class: className,
    variant,
    role = "alert",
    ref = $bindable(null),
    children,
    ...restProps
  }: AlertProps = $props()
</script>

<div
  bind:this={ref}
  data-slot="alert"
  data-variant={variant ?? "info"}
  {role}
  class={cn(alertVariants({ variant }), className)}
  {...restProps}
>
  {@render children?.()}
</div>
