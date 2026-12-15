<script lang="ts">
  import { Collapsible as CollapsiblePrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type CollapsibleProps = Omit<
    CollapsiblePrimitive.RootProps,
    "class" | "open" | "onOpenChange" | "onOpenChangeComplete"
  > & {
    class?: string | undefined
    open?: boolean | undefined
    onOpenChange?: ((open: boolean) => void) | undefined
    onOpenChangeComplete?: ((open: boolean) => void) | undefined
  }

  let {
    class: className,
    open = $bindable<boolean | undefined>(undefined),
    onOpenChange,
    onOpenChangeComplete,
    ref = $bindable(null),
    ...restProps
  }: CollapsibleProps = $props()

  let uncontrolledOpen = $state(false)
</script>

<CollapsiblePrimitive.Root
  bind:ref
  bind:open={
    () => open ?? uncontrolledOpen,
    (next) => {
      if (open === undefined) {
        uncontrolledOpen = next
      } else if (!onOpenChange) {
        open = next
      }
      onOpenChange?.(next)
    }
  }
  onOpenChangeComplete={(next) => {
    onOpenChangeComplete?.(next)
  }}
  data-slot="collapsible"
  class={cn(className)}
  {...restProps}
/>
