// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils;
// text-body-xs for upstream's text sizes (no letter-spacing), and
// focus-visible:focus-fill on items (STY-015 D5): the pointer highlights an item with the
// muted surface (`focus:bg-accent`) and the keyboard fills it yellow, as a DHCW link or
// button, rather than ringing it; the items have 4px corners, and no child forces
// `accent-foreground` onto the fill. Tokens replace upstream's tints and shadows (lint
// rejects opacity modifiers and `dark:` overrides): popups are ring-border with
// shadow-popup, and a focused destructive item is the danger status. The upstream parts
// nothing uses are left out (knip), the submenu's among them: when one is added, decide
// its trigger's open-state `bg-accent`, which would sort after (and hide) the fill on a
// focused open trigger. `DropdownMenuLabel` adds `variant="summary"` for multi-line
// identity headers, and `DropdownMenuItem` adds `size="comfortable"` for roomier touch
// rows such as Jump to (CHO-108).
import { Menu as MenuPrimitive } from "@base-ui/react/menu"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { CheckIcon } from "lucide-react"

function DropdownMenu({ ...props }: MenuPrimitive.Root.Props) {
  return <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />
}

function DropdownMenuTrigger({ ...props }: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />
}

function DropdownMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  className,
  ...props
}: MenuPrimitive.Popup.Props &
  Pick<
    MenuPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className="isolate z-50 outline-none"
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "z-50 max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-popup ring-1 ring-border duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95",
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  )
}

function DropdownMenuGroup({ ...props }: MenuPrimitive.Group.Props) {
  return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />
}

const dropdownMenuLabelVariants = cva(
  "px-1.5 py-1 text-body-xs font-medium data-inset:pl-7",
  {
    variants: {
      variant: {
        default: "text-muted-foreground",
        summary: "flex flex-col gap-0.5 text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function DropdownMenuLabel({
  className,
  inset,
  variant = "default",
  ...props
}: MenuPrimitive.GroupLabel.Props &
  VariantProps<typeof dropdownMenuLabelVariants> & {
    inset?: boolean
  }) {
  return (
    <MenuPrimitive.GroupLabel
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(dropdownMenuLabelVariants({ variant }), className)}
      {...props}
    />
  )
}

const dropdownMenuItemVariants = cva(
  "group/dropdown-menu-item relative flex cursor-default items-center rounded-lg px-1.5 text-body-xs outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus-visible:focus-fill data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-status-danger-bg data-[variant=destructive]:focus:text-status-danger-fg data-[variant=destructive]:focus-visible:focus-fill data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive",
  {
    variants: {
      size: {
        default: "gap-1.5 py-1",
        comfortable: "gap-2 py-1.5",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
)

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  size = "default",
  ...props
}: MenuPrimitive.Item.Props &
  VariantProps<typeof dropdownMenuItemVariants> & {
    inset?: boolean
    variant?: "default" | "destructive"
  }) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(dropdownMenuItemVariants({ size }), className)}
      {...props}
    />
  )
}

function DropdownMenuRadioGroup({ ...props }: MenuPrimitive.RadioGroup.Props) {
  return (
    <MenuPrimitive.RadioGroup
      data-slot="dropdown-menu-radio-group"
      {...props}
    />
  )
}

function DropdownMenuRadioItem({
  className,
  children,
  inset,
  ...props
}: MenuPrimitive.RadioItem.Props & {
  inset?: boolean
}) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      data-inset={inset}
      className={cn(
        "relative flex cursor-default items-center gap-1.5 rounded-lg py-1 pr-8 pl-1.5 text-body-xs outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus-visible:focus-fill data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-radio-item-indicator"
      >
        <MenuPrimitive.RadioItemIndicator>
          <CheckIcon />
        </MenuPrimitive.RadioItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
}
