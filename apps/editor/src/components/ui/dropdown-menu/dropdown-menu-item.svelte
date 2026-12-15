<script lang="ts">
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type DropdownMenuItemProps = Omit<
    DropdownMenuPrimitive.ItemProps,
    "class"
  > & {
    class?: string | undefined
    inset?: boolean
    variant?: "default" | "destructive"
    /** Alias for `closeOnSelect` (default `true`). */
    closeOnClick?: boolean
  }

  let {
    class: className,
    inset,
    variant = "default",
    closeOnClick,
    closeOnSelect,
    disabled = false,
    onclick,
    ref = $bindable(null),
    ...restProps
  }: DropdownMenuItemProps = $props()
</script>

<DropdownMenuPrimitive.Item
  bind:ref
  data-slot="dropdown-menu-item"
  data-inset={inset ? "" : undefined}
  data-variant={variant}
  closeOnSelect={closeOnSelect ?? closeOnClick ?? true}
  {disabled}
  onclick={disabled ? undefined : onclick}
  class={cn(
    "group/dropdown-menu-item relative flex cursor-default items-center gap-1.5 rounded-lg px-1.5 py-1 text-body-xs outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus-visible:focus-fill data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-status-danger-bg data-[variant=destructive]:focus:text-status-danger-fg data-[variant=destructive]:focus-visible:focus-fill data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive",
    className,
  )}
  {...restProps}
/>
