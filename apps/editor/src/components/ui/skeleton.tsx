// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils; 4px corners
// (`rounded-lg`, DHCW's radius) for upstream's `rounded-md`, with a `pill` shape
// (`rounded-full`) for rounded placeholders such as the roadmap swatch bar (CHO-108).
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const skeletonVariants = cva("animate-pulse bg-muted", {
  variants: {
    shape: {
      default: "rounded-lg",
      pill: "rounded-full",
    },
  },
  defaultVariants: {
    shape: "default",
  },
})

function Skeleton({
  className,
  shape = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof skeletonVariants>) {
  return (
    <div
      data-slot="skeleton"
      className={cn(skeletonVariants({ shape }), className)}
      {...props}
    />
  )
}

export { Skeleton }
