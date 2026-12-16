// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils;
// text-body-xs for upstream's text-sm (no letter-spacing); a hovered link is --link-hover,
// as --primary is a fill only; square corners, like DHCW's panels and the cards beside
// it, for `rounded-xl` (DEF-007). `Empty` owns its two surface variants (`default`
// dashed outline for embedded empty states, `card` page-standing filled panel),
// `EmptyMedia` is a 48px bordered muted tile with a 20px icon, and `EmptyDescription`
// sets `text-pretty` (CHO-108, CHO-110). `EmptyTitle`, which nothing uses, is left out
// (knip).
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const emptyVariants = cva(
  "flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-4 border text-center text-balance",
  {
    variants: {
      variant: {
        default: "border-dashed p-6",
        card: "min-h-72 border-solid bg-card px-6 py-12",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function Empty({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof emptyVariants>) {
  return (
    <div
      data-slot="empty"
      data-variant={variant}
      className={cn(emptyVariants({ variant }), className)}
      {...props}
    />
  )
}

function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-header"
      className={cn("flex max-w-sm flex-col items-center gap-2", className)}
      {...props}
    />
  )
}

function EmptyMedia({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-icon"
      className={cn(
        "mb-2 flex size-12 shrink-0 items-center justify-center rounded-lg border bg-muted text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
        className,
      )}
      {...props}
    />
  )
}

function EmptyDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <div
      data-slot="empty-description"
      className={cn(
        "text-body-xs text-pretty text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-link-hover",
        className,
      )}
      {...props}
    />
  )
}

function EmptyContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-content"
      className={cn(
        "flex w-full max-w-sm min-w-0 flex-col items-center gap-2.5 text-body-xs text-balance",
        className,
      )}
      {...props}
    />
  )
}

export { Empty, EmptyHeader, EmptyDescription, EmptyContent, EmptyMedia }
