<script lang="ts">
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type DropdownMenuLabelProps = Omit<
    DropdownMenuPrimitive.GroupHeadingProps,
    "class"
  > & {
    class?: string | undefined
    inset?: boolean
  }

  let {
    class: className,
    inset,
    ref = $bindable(null),
    ...restProps
  }: DropdownMenuLabelProps = $props()
</script>

<!--
  `bits-ui`'s `DropdownMenu.Group` links `aria-labelledby` to this heading's `id`, so
  assistive technology still reads the label as the group's accessible name even with
  `aria-hidden="true"` (W3C AccName 1.2). Hiding the heading node itself keeps
  `role="menu"`'s required owned children clean (no stray non-menuitem text node inside
  the menu or group, matching Base UI's `Menu.GroupLabel` and the committed E2E ARIA
  snapshots). Trade-off: in API-mode `AccountMenu`, the identity header sits in a
  `DropdownMenuGroup` with no `menuitem` children of its own, so its text is exposed only
  as that empty group's accessible name; revisiting that needs a coordinated ARIA snapshot
  update.
-->
<DropdownMenuPrimitive.GroupHeading
  bind:ref
  aria-hidden="true"
  data-slot="dropdown-menu-label"
  data-inset={inset ? "" : undefined}
  class={cn(
    "px-1.5 py-1 text-body-xs font-medium text-muted-foreground data-inset:pl-7",
    className,
  )}
  {...restProps}
/>
