<script lang="ts">
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { cssomStyle, stripStyleProp } from "../csp-style"
  import { getDropdownMenuContext } from "./dropdown-menu-context"

  type DropdownMenuContentProps = Omit<
    DropdownMenuPrimitive.ContentProps,
    "class" | "child"
  > & {
    class?: string | undefined
  }

  let {
    align = "start",
    alignOffset = 0,
    side = "bottom",
    sideOffset = 4,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledby,
    class: className,
    ref = $bindable(null),
    children,
    ...restProps
  }: DropdownMenuContentProps = $props()

  const menuContext = getDropdownMenuContext()
  const resolvedLabelledby = $derived(
    ariaLabelledby ?? (ariaLabel ? undefined : menuContext?.triggerId),
  )
</script>

<DropdownMenuPrimitive.Portal>
  <DropdownMenuPrimitive.Content
    bind:ref
    {align}
    {alignOffset}
    {side}
    {sideOffset}
    {...restProps}
  >
    {#snippet child({ props, wrapperProps, open })}
      <div
        {@attach cssomStyle(wrapperProps.style)}
        {...stripStyleProp(wrapperProps)}
        class={cn(
          typeof wrapperProps.class === "string"
            ? wrapperProps.class
            : undefined,
          "isolate z-50 outline-none",
        )}
      >
        <div
          {@attach cssomStyle(props.style)}
          {...stripStyleProp(props)}
          aria-label={ariaLabel}
          aria-labelledby={resolvedLabelledby}
          data-slot="dropdown-menu-content"
          data-open={open ? "" : undefined}
          data-closed={!open ? "" : undefined}
          class={cn(
            "z-50 max-h-(--bits-dropdown-menu-content-available-height) w-(--bits-dropdown-menu-anchor-width) min-w-32 origin-(--bits-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-popup ring-1 ring-border duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95",
            className,
          )}
        >
          {@render children?.()}
        </div>
      </div>
    {/snippet}
  </DropdownMenuPrimitive.Content>
</DropdownMenuPrimitive.Portal>
