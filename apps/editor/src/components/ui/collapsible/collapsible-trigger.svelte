<script lang="ts">
  import { Collapsible as CollapsiblePrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type CollapsibleTriggerProps = Omit<
    CollapsiblePrimitive.TriggerProps,
    "class"
  > & {
    class?: string | undefined
  }

  let {
    class: className,
    ref = $bindable(null),
    ...restProps
  }: CollapsibleTriggerProps = $props()
</script>

<CollapsiblePrimitive.Trigger
  bind:ref
  data-slot="collapsible-trigger"
  class={cn(className)}
  {...restProps}
/>
