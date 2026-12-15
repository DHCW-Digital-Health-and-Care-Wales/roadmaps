<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
  // DHCW's label (src/components/forms/_label.scss at the pinned release): bold body text
  // above its field.
  import type { Snippet } from "svelte"
  import type { HTMLLabelAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type LabelProps = Omit<HTMLLabelAttributes, "class"> & {
    class?: string | undefined
    ref?: HTMLLabelElement | null
    children?: Snippet
  }

  let {
    class: className,
    for: htmlFor,
    ref = $bindable(null),
    children,
    ...restProps
  }: LabelProps = $props()
</script>

<label
  bind:this={ref}
  for={htmlFor}
  data-slot="label"
  class={cn("block text-body font-bold", className)}
  {...restProps}
>
  {@render children?.()}
</label>
