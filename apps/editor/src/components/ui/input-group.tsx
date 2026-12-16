// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. Styled to match
// DHCW's text input (`src/components/ui/input.tsx`): square corners, a 2px --input border,
// body text, DHCW's `focus-ring` when the control has `:focus-visible`, disabled muted
// surface and destructive border on `aria-invalid`, with no `dark:` overrides or opacity
// modifiers. Unified at 40px (`h-10`) so every single-line input group sits flush beside
// 40px buttons, with consistent `pr-1` trailing addon padding and foreground button ink
// (CHO-110). `InputGroupInput` renders `@base-ui/react/input` directly as a borderless
// control (rather than wrapping `Input`, whose `focus-visible:focus-ring` cannot be
// cancelled by `ring-0`), hiding WebKit's native search cancel button on `type="search"`.
// `InputGroupButton` keeps `Button`'s `icon-sm` size. Replaces upstream's unnamed
// `role="group"` (plain `div` on `InputGroup`, `role="presentation"` on `InputGroupAddon`
// for its click-to-focus handler) so the accessibility tree keeps the input and trailing
// button as direct siblings; omits unused `InputGroupTextarea`, `InputGroupText` and
// block-aligned addons (knip).
import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"

function InputGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="input-group"
      className={cn(
        "group/input-group relative flex h-10 w-full min-w-0 items-center rounded-none border-2 border-input bg-background text-body text-foreground outline-none has-[[data-slot=input-group-control]:disabled]:cursor-not-allowed has-[[data-slot=input-group-control]:disabled]:bg-muted has-[[data-slot=input-group-control]:disabled]:text-muted-foreground has-[[data-slot=input-group-control]:focus-visible]:focus-ring has-[[data-slot=input-group-control][aria-invalid=true]]:border-destructive has-[>[data-align=inline-end]]:[&>[data-slot=input-group-control]]:pr-1.5 has-[>[data-align=inline-start]]:[&>[data-slot=input-group-control]]:pl-1.5",
        className,
      )}
      {...props}
    />
  )
}

const inputGroupAddonVariants = cva(
  "flex h-auto shrink-0 cursor-text items-center justify-center gap-2 text-body-xs font-medium text-muted-foreground select-none [&>svg:not([class*='size-'])]:size-5",
  {
    variants: {
      align: {
        "inline-start": "order-first pl-2",
        "inline-end": "order-last pr-1",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
)

function InputGroupAddon({
  className,
  align = "inline-start",
  onClick,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      role="presentation"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(event) => {
        onClick?.(event)
        if (event.target instanceof Element && event.target.closest("button")) {
          return
        }
        event.currentTarget.parentElement
          ?.querySelector<HTMLInputElement>("[data-slot=input-group-control]")
          ?.focus()
      }}
      {...props}
    />
  )
}

function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "icon-sm",
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type={type}
      variant={variant}
      size={size}
      className={className}
      {...props}
    />
  )
}

function InputGroupInput({
  className,
  type,
  ...props
}: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input-group-control"
      className={cn(
        "h-full min-h-0 w-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-2 py-0 text-body text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-transparent disabled:text-muted-foreground",
        type === "search" &&
          "[&::-webkit-search-cancel-button]:appearance-none",
        className,
      )}
      {...props}
    />
  )
}

export { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput }
