// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
// DHCW's checkbox (src/components/forms/_checkboxes.scss at the pinned release): a 40px
// square with the text input's 2px --input border, square corners and background, a
// tick in the text colour when checked, and the `focus-ring` on focus. The root is a
// `<span>`, so its disabled state is `data-disabled`, not `:disabled`. Upstream's sizes,
// tints, rings and `dark:` overrides go. A compact 24px square fits the optional
// bilingual choice beside the invitation message (STY-113 D17).
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { CheckIcon } from "lucide-react"
import { cn } from "@/lib/utils"

function Checkbox({
  className,
  size = "default",
  ...props
}: CheckboxPrimitive.Root.Props & { size?: "default" | "sm" }) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-none border-2 border-input bg-background text-foreground outline-none focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:bg-muted",
        size === "sm" ? "size-6" : "size-10",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className={cn(
          "grid place-content-center",
          size === "sm" ? "[&>svg]:size-4" : "[&>svg]:size-7",
        )}
      >
        <CheckIcon aria-hidden="true" strokeWidth={3.5} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
