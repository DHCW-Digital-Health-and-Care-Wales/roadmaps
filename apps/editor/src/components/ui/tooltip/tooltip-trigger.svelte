<script lang="ts">
  import { Tooltip as TooltipPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type TooltipTriggerProps = Omit<TooltipPrimitive.TriggerProps, "class"> & {
    class?: string | undefined
  }

  let {
    class: className,
    ref = $bindable(null),
    ...restProps
  }: TooltipTriggerProps = $props()
</script>

<TooltipPrimitive.Trigger
  bind:ref
  data-slot="tooltip-trigger"
  class={cn(className)}
  {...restProps}
/>
