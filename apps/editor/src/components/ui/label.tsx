// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
// DHCW's label (src/components/forms/_label.scss at the pinned release): bold body text
// above its field, with a `sm` size (`text-body-xs`) for nested sub-labels inside
// form sections (CHO-108, CHO-110).
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const labelVariants = cva("block font-bold", {
  variants: {
    size: {
      default: "text-body",
      sm: "text-body-xs",
    },
  },
  defaultVariants: {
    size: "default",
  },
})

function Label({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"label"> & VariantProps<typeof labelVariants>) {
  return (
    // `htmlFor` comes through the props, as upstream's does.
    // eslint-disable-next-line jsx-a11y-x/label-has-associated-control
    <label
      data-slot="label"
      className={cn(labelVariants({ size }), className)}
      {...props}
    />
  )
}

export { Label }
