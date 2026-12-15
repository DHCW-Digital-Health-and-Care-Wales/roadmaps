<script lang="ts">
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type DropdownMenuSeparatorProps = Omit<
    DropdownMenuPrimitive.SeparatorProps,
    "class"
  > & {
    class?: string | undefined
  }

  let {
    class: className,
    ref = $bindable(null),
    ...restProps
  }: DropdownMenuSeparatorProps = $props()
</script>

<DropdownMenuPrimitive.Separator
  bind:ref
  data-slot="dropdown-menu-separator"
  class={cn("-mx-1 my-1 h-px bg-border", className)}
  {...restProps}
/>
