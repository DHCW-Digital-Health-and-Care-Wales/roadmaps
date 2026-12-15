<script lang="ts">
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { getDropdownMenuContext } from "./dropdown-menu-context"

  type DropdownMenuTriggerProps = Omit<
    DropdownMenuPrimitive.TriggerProps,
    "class"
  > & {
    class?: string | undefined
  }

  let {
    id,
    class: className,
    ref = $bindable(null),
    ...restProps
  }: DropdownMenuTriggerProps = $props()

  const fallbackId = $props.id()
  const resolvedId = $derived(id ?? fallbackId)
  const menuContext = getDropdownMenuContext()

  $effect.pre(() => {
    if (menuContext) {
      menuContext.triggerId = resolvedId
    }
  })
</script>

<DropdownMenuPrimitive.Trigger
  id={resolvedId}
  bind:ref
  data-slot="dropdown-menu-trigger"
  class={cn(className)}
  {...restProps}
/>
