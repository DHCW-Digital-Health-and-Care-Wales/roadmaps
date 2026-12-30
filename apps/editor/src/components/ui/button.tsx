// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
// DHCW's button (src/foundations/_button-base.scss, src/components/actions/_button.scss at
// the pinned release): bold text, 4px corners, a 2px bottom bar (`shadow-control`), and
// half opacity with no bar when disabled, including a button that stays focusable
// (`data-disabled`). Variants: `default` (primary), `secondary` (white, grey border and bar),
// `toggle` (transparent secondary over a non-focusable pressed-state wrapper so
// `aria-pressed` shading never hides `focus-fill`), `subtle` (neutral grey fill with no
// border or bar, for inline disclosures beside links), `destructive` (DHCW's solid red
// warning button), `ghost`, `header` (white on the navy header band, with DHCW's grey
// border and a lighter hover), `navigation` (white on the navy navigation with no
// border, DHCW's active blue on hover, as its links are), and `frame` (contrasting
// outline button on the framed-paper snapshot bar, STY-229); upstream's `outline`, `link` and
// the xs/lg sizes are gone, so a group is always 40px (`default`, `icon`) or 32px (`sm`,
// `icon-sm`). Extra variant axes keep call sites free of restyling (CHO-108, CHO-110):
// `iconBelow` (for `size="default"`) collapses a button's padding and width to a 40px icon
// square below a breakpoint (callers hide the label text); `phone="compact"` shrinks 40px
// buttons (`icon`, `iconBelow`, and `default` padding) below `sm` (no effect on
// `sm`/`icon-sm`); `wrap` (boolean, for labelled `default`/`sm` buttons) lets long labels
// wrap; `join` squares one edge for a segmented control.
// focus-visible:focus-fill for upstream's ring, and no `dark:` overrides, which would beat
// the focus fill in the dark theme. Hovers are --primary-hover, --secondary-hover, --muted
// and --destructive-hover (the fill is --destructive-fill, as --destructive is the text red);
// `transition` for upstream's `transition-all`, so that a button given another size has it
// at once, and what is measured around it (a pinned header) is measured right.
// aria-invalid shows only the destructive border. Pressed moves the button 1px, as DHCW's;
// DHCW's darker pressed fill is not ported.
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent font-bold transition outline-none select-none focus-visible:focus-fill active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none aria-invalid:border-destructive data-disabled:pointer-events-none data-disabled:opacity-50 data-disabled:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-primary bg-primary text-primary-foreground shadow-control hover:bg-primary-hover",
        secondary:
          "border-input bg-background text-foreground shadow-control-edge hover:bg-muted",
        toggle:
          "border-input bg-transparent text-foreground shadow-control-edge hover:bg-muted",
        subtle:
          "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        destructive:
          "border-destructive-fill bg-destructive-fill text-destructive-foreground shadow-control hover:border-destructive-hover hover:bg-destructive-hover",
        ghost: "text-foreground hover:bg-muted aria-expanded:bg-muted",
        header:
          "border-header-border text-header-foreground hover:bg-header-hover aria-expanded:bg-header-hover",
        navigation: "text-sidebar-foreground hover:bg-sidebar-accent",
        frame:
          "border-snapshot-frame-foreground text-snapshot-frame-foreground hover:bg-snapshot-frame-hover",
      },
      size: {
        default:
          "h-10 gap-2 px-4 text-body has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        sm: "h-8 gap-1.5 px-3 text-body-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
        icon: "size-10",
        "icon-sm": "size-8",
      },
      iconBelow: {
        none: "",
        sm: "max-sm:gap-0 max-sm:px-0 max-sm:has-data-[icon=inline-end]:px-0 max-sm:has-data-[icon=inline-start]:px-0",
        md: "max-md:gap-0 max-md:px-0 max-md:has-data-[icon=inline-end]:px-0 max-md:has-data-[icon=inline-start]:px-0",
        lg: "max-lg:gap-0 max-lg:px-0 max-lg:has-data-[icon=inline-end]:px-0 max-lg:has-data-[icon=inline-start]:px-0",
      },
      phone: {
        default: "",
        compact: "",
      },
      wrap: {
        false: "whitespace-nowrap",
        true: "h-auto whitespace-normal",
      },
      join: {
        none: "",
        left: "rounded-l-none",
        right: "rounded-r-none",
        top: "rounded-t-none",
        bottom: "rounded-b-none",
      },
    },
    compoundVariants: [
      { size: "default", wrap: true, className: "min-h-10 py-2" },
      { size: "sm", wrap: true, className: "min-h-8 py-1" },
      { size: "default", iconBelow: "sm", className: "max-sm:w-10" },
      { size: "default", iconBelow: "md", className: "max-md:w-10" },
      { size: "default", iconBelow: "lg", className: "max-lg:w-10" },
      {
        size: "default",
        iconBelow: "none",
        phone: "compact",
        className: "max-sm:px-3",
      },
      { size: "icon", phone: "compact", className: "max-sm:size-8" },
      {
        size: "default",
        iconBelow: ["sm", "md", "lg"],
        phone: "compact",
        className: "max-sm:size-8",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
      iconBelow: "none",
      phone: "default",
      wrap: false,
      join: "none",
    },
  },
)

function Button({
  className,
  variant = "default",
  size = "default",
  iconBelow = "none",
  phone = "default",
  wrap = false,
  join = "none",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(
        buttonVariants({ variant, size, iconBelow, phone, wrap, join }),
        className,
      )}
      {...props}
    />
  )
}

export { Button, buttonVariants }
