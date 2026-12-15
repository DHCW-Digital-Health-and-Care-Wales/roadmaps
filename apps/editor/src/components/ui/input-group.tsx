// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. Styled to match
// DHCW's text input (`src/components/ui/input.tsx`): square corners, a 2px --input border,
// body text, DHCW's `focus-ring` when the control has `:focus-visible`, disabled muted
// surface and destructive border on `aria-invalid`, with no `dark:` overrides or opacity
// modifiers. Adds `size` (`default` min-h-10, matching `Input`, and `compact` h-10 flush
// beside 40px buttons). `InputGroupInput` renders `@base-ui/react/input` directly as a
// borderless control (rather than wrapping `Input`, whose `focus-visible:focus-ring`
// cannot be cancelled by `ring-0`), hiding WebKit's native search cancel button on
// `type="search"`. `InputGroupButton` keeps `Button`'s `icon-sm` size and adds
// `tone="muted"` for quiet inline controls. Replaces upstream's unnamed `role="group"`
// (plain `div` on `InputGroup`, `role="presentation"` on `InputGroupAddon` for its
// click-to-focus handler) so the accessibility tree keeps the input and trailing button
// as direct siblings; omits unused `InputGroupTextarea`, `InputGroupText` and
// block-aligned addons (knip).
import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"

const inputGroupVariants = cva(
  "group/input-group relative flex w-full min-w-0 items-center rounded-none border-2 border-input bg-background text-body text-foreground outline-none has-[[data-slot=input-group-control]:disabled]:cursor-not-allowed has-[[data-slot=input-group-control]:disabled]:bg-muted has-[[data-slot=input-group-control]:disabled]:text-muted-foreground has-[[data-slot=input-group-control]:focus-visible]:focus-ring has-[[data-slot=input-group-control][aria-invalid=true]]:border-destructive has-[>[data-align=inline-end]]:[&>[data-slot=input-group-control]]:pr-1.5 has-[>[data-align=inline-start]]:[&>[data-slot=input-group-control]]:pl-1.5",
  {
    variants: {
      size: {
        default: "min-h-10",
        compact: "h-10",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
)

function InputGroup({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupVariants>) {
  return (
    <div
      data-slot="input-group"
      data-size={size}
      className={cn(inputGroupVariants({ size }), className)}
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
        "inline-end":
          "order-last pr-1 group-data-[size=compact]/input-group:pr-0.5",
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

const inputGroupButtonVariants = cva("", {
  variants: {
    tone: {
      default: "",
      muted: "text-muted-foreground hover:text-foreground",
    },
  },
  defaultVariants: {
    tone: "default",
  },
})

function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "icon-sm",
  tone = "default",
  ...props
}: React.ComponentProps<typeof Button> &
  VariantProps<typeof inputGroupButtonVariants>) {
  return (
    <Button
      type={type}
      variant={variant}
      size={size}
      className={cn(inputGroupButtonVariants({ tone }), className)}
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
        "h-full min-h-0 w-full min-w-0 flex-1 rounded-none border-0 bg-transparent p-2 text-body text-foreground outline-none group-data-[size=compact]/input-group:py-0 placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-transparent disabled:text-muted-foreground",
        type === "search" &&
          "[&::-webkit-search-cancel-button]:appearance-none",
        className,
      )}
      {...props}
    />
  )
}

export { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput }
