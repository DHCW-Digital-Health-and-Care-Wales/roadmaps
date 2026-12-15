<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils;
  // text-body-xs for upstream's text sizes (no letter-spacing), and
  // focus-visible:focus-fill on items (STY-015 D5): the pointer highlights an item with the
  // muted surface (`focus:bg-accent`) and the keyboard fills it yellow, as a DHCW link or
  // button, rather than ringing it; the items have 4px corners, and no child forces
  // `accent-foreground` onto the fill. Tokens replace upstream's tints and shadows (lint
  // rejects opacity modifiers and `dark:` overrides): popups are ring-border with
  // shadow-popup, and a focused destructive item is the danger status. The upstream parts
  // nothing uses are left out (knip).
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"

  import {
    type DropdownMenuContext,
    setDropdownMenuContext,
  } from "./dropdown-menu-context"

  type DropdownMenuProps = Omit<
    DropdownMenuPrimitive.RootProps,
    "open" | "onOpenChange" | "onOpenChangeComplete"
  > & {
    open?: boolean | undefined
    onOpenChange?: ((open: boolean) => void) | undefined
    onOpenChangeComplete?: ((open: boolean) => void) | undefined
  }

  let {
    open = $bindable<boolean | undefined>(undefined),
    onOpenChange,
    onOpenChangeComplete,
    children,
    ...restProps
  }: DropdownMenuProps = $props()

  const menuContext = $state<DropdownMenuContext>({ triggerId: undefined })
  setDropdownMenuContext(menuContext)

  let uncontrolledOpen = $state(false)
</script>

<DropdownMenuPrimitive.Root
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
  {...restProps}
>
  {@render children?.()}
</DropdownMenuPrimitive.Root>
