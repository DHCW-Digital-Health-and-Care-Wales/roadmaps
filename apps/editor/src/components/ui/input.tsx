// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
// DHCW's text input (src/components/forms/_input.scss at the pinned release): a 2px
// --input border, square corners, body text, at least 40px tall, the `focus-ring` on
// focus and a destructive border when `aria-invalid`. Adds `variant="mono"` for shareable
// URLs and tokens (CHO-108); inputs with leading icons or trailing controls use
// `InputGroup` (`src/components/ui/input-group.tsx`).
import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

/** Shared with `Textarea`, so the two fields look alike. */
export const inputClasses =
  "w-full min-w-0 rounded-none border-2 border-input bg-background p-2 text-body text-foreground outline-none placeholder:text-muted-foreground focus-visible:focus-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive"

const inputVariants = cva(`${inputClasses} min-h-10`, {
  variants: {
    variant: {
      default: "",
      mono: "font-mono",
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

function Input({
  className,
  type,
  variant = "default",
  ...props
}: React.ComponentProps<"input"> & VariantProps<typeof inputVariants>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(inputVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Input }
