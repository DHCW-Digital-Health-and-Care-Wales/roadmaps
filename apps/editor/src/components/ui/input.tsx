// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
// DHCW's text input (src/components/forms/_input.scss at the pinned release): a 2px
// --input border, square corners, body text, at least 40px tall, the `focus-ring` on
// focus and a destructive border when `aria-invalid`. Variants cover `mono` typography for
// shareable URLs/tokens, `size="compact"` (40px flush beside icon buttons), and optional
// `startAdornment`/`endAdornment` slots so icons and inline buttons keep their clearance
// without call-site padding overrides (CHO-108).
import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

/** Shared with `Textarea`, so the two fields look alike. */
export const inputClasses =
  "w-full min-w-0 rounded-none border-2 border-input bg-background p-2 text-body text-foreground outline-none placeholder:text-muted-foreground focus-visible:focus-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive"

const inputVariants = cva(inputClasses, {
  variants: {
    variant: {
      default: "",
      mono: "font-mono",
    },
    size: {
      default: "min-h-10",
      compact: "h-10 py-0",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
})

function Input({
  className,
  type,
  variant = "default",
  size = "default",
  startAdornment,
  endAdornment,
  ...props
}: Omit<React.ComponentProps<"input">, "size"> &
  VariantProps<typeof inputVariants> & {
    /** Decorative leading icon, positioned inside the start of the field. */
    startAdornment?: React.ReactNode
    /** Trailing control (e.g. clear or expand button), positioned inside the end of the field. */
    endAdornment?: React.ReactNode
  }) {
  const adorned = startAdornment !== undefined || endAdornment !== undefined
  const hasStart = Boolean(startAdornment)
  const hasEnd = Boolean(endAdornment)

  const input = (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        inputVariants({ variant, size }),
        hasStart && "pl-9",
        hasEnd && "pr-11 [&::-webkit-search-cancel-button]:appearance-none",
        !adorned && className,
      )}
      {...props}
    />
  )

  if (!adorned) return input

  return (
    <div
      data-slot="input-wrapper"
      className={cn("relative w-full min-w-0", className)}
    >
      {hasStart && (
        <span className="pointer-events-none absolute top-1/2 left-2.5 flex -translate-y-1/2 items-center text-muted-foreground [&_svg]:size-5">
          {startAdornment}
        </span>
      )}
      {input}
      {hasEnd && (
        <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center">
          {endAdornment}
        </div>
      )}
    </div>
  )
}

export { Input }
