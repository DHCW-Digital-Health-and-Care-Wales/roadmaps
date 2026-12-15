<script lang="ts">
  import { Check } from "@lucide/svelte"
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"
  import type { Snippet } from "svelte"

  import { cn } from "@/lib/utils"

  type DropdownMenuRadioItemProps = Omit<
    DropdownMenuPrimitive.RadioItemProps,
    "class" | "children" | "child"
  > & {
    class?: string | undefined
    inset?: boolean
    /** Alias for `closeOnSelect` (default `true`). */
    closeOnClick?: boolean
    children?: Snippet
  }

  let {
    class: className,
    children: itemChildren,
    inset,
    closeOnClick,
    closeOnSelect,
    disabled = false,
    onclick,
    ref = $bindable(null),
    ...restProps
  }: DropdownMenuRadioItemProps = $props()
</script>

<DropdownMenuPrimitive.RadioItem
  bind:ref
  data-slot="dropdown-menu-radio-item"
  data-inset={inset ? "" : undefined}
  closeOnSelect={closeOnSelect ?? closeOnClick ?? true}
  {disabled}
  onclick={disabled ? undefined : onclick}
  class={cn(
    "relative flex cursor-default items-center gap-1.5 rounded-lg py-1 pr-8 pl-1.5 text-body-xs outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus-visible:focus-fill data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    className,
  )}
  {...restProps}
>
  {#snippet children({ checked })}
    <span
      class="pointer-events-none absolute right-2 flex items-center justify-center"
      data-slot="dropdown-menu-radio-item-indicator"
    >
      {#if checked}
        <Check aria-hidden="true" />
      {/if}
    </span>
    {@render itemChildren?.()}
  {/snippet}
</DropdownMenuPrimitive.RadioItem>
