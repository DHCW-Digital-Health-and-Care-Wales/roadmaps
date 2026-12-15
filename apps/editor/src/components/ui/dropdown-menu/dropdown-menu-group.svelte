<script lang="ts">
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type DropdownMenuGroupProps = Omit<
    DropdownMenuPrimitive.GroupProps,
    "class"
  > & {
    class?: string | undefined
  }

  let {
    class: className,
    ref = $bindable(null),
    ...restProps
  }: DropdownMenuGroupProps = $props()
</script>

<DropdownMenuPrimitive.Group
  bind:ref
  data-slot="dropdown-menu-group"
  class={cn(className)}
  {...restProps}
/>
