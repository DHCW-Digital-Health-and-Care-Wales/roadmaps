// Deviates from upstream shadcn (ADR-010, STY-217 D3): imports cn from @/lib/utils,
// drops unused `ButtonGroupText` and the `buttonGroupVariants` export (knip), removes
// the right/bottom border on a control immediately before `ButtonGroupSeparator` so the
// seam stays 1px wide, and adapts `ButtonGroupSeparator` to DHCW's 2px button bottom bar
// (`shadow-control` / `shadow-control-edge`), split-seam colour (`--header-border` on
// primary, `--input` on secondary) and disabled state (`data-disabled:opacity-50` with
// no bar) so a split button keeps an unbroken bottom bar across both halves and the
// separator.
//
// Two grouping mechanisms coexist intentionally until STY-311 retires ButtonGroup:
// - `ButtonGroup` (`components/ui/button-group.tsx`) groups adjacent controls (such as
//   `SplitButton` in `components/layout/split-button.tsx`).
// - `Button`'s `join` variant axis (`components/ui/button.tsx`) squares edges for
//   `SegmentedSwitch` (`features/roadmaps/components/segmented-switch.tsx`), whose
//   non-focusable pressed-state wrappers sit between adjacent `Button`s.
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

import { Separator } from "@/components/ui/separator"

const buttonGroupVariants = cva(
  "flex w-fit items-stretch *:focus-visible:relative *:focus-visible:z-10 has-[>[data-slot=button-group]]:gap-2 has-[select[aria-hidden=true]:last-child]:[&>[data-slot=select-trigger]:last-of-type]:rounded-r-lg [&>[data-slot=select-trigger]:not([class*='w-'])]:w-fit [&>input]:flex-1",
  {
    variants: {
      orientation: {
        horizontal:
          "*:data-slot:rounded-r-none [&>[data-slot]:has(+[data-slot=button-group-separator])]:border-r-0 [&>[data-slot]:not(:has(~[data-slot]))]:rounded-r-lg! [&>[data-slot]~[data-slot]]:rounded-l-none [&>[data-slot]~[data-slot]]:border-l-0",
        vertical:
          "flex-col *:data-slot:rounded-b-none [&>[data-slot]:has(+[data-slot=button-group-separator])]:border-b-0 [&>[data-slot]:not(:has(~[data-slot]))]:rounded-b-lg! [&>[data-slot]~[data-slot]]:rounded-t-none [&>[data-slot]~[data-slot]]:border-t-0",
      },
    },
    defaultVariants: {
      orientation: "horizontal",
    },
  },
)

function ButtonGroup({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof buttonGroupVariants>) {
  return (
    <div
      role="group"
      data-slot="button-group"
      data-orientation={orientation}
      className={cn(buttonGroupVariants({ orientation }), className)}
      {...props}
    />
  )
}

// `default` caps both vertical (horizontal group) and horizontal (vertical group) seams
// with 1px `border-primary` so the 1px divider never touches the outer edge.
const buttonGroupSeparatorVariants = cva(
  "relative self-stretch data-disabled:opacity-50 data-horizontal:w-auto data-vertical:h-auto",
  {
    variants: {
      variant: {
        default:
          "bg-header-border data-horizontal:border-x data-horizontal:border-primary data-vertical:border-y data-vertical:border-primary data-vertical:shadow-control data-vertical:data-disabled:shadow-none",
        secondary:
          "bg-input data-vertical:shadow-control-edge data-vertical:data-disabled:shadow-none",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  },
)

function ButtonGroupSeparator({
  className,
  orientation = "vertical",
  variant = "secondary",
  disabled = false,
  ...props
}: React.ComponentProps<typeof Separator> &
  VariantProps<typeof buttonGroupSeparatorVariants> & {
    disabled?: boolean
  }) {
  return (
    <Separator
      data-slot="button-group-separator"
      data-disabled={disabled ? "" : undefined}
      orientation={orientation}
      className={cn(buttonGroupSeparatorVariants({ variant }), className)}
      {...props}
    />
  )
}

export { ButtonGroup, ButtonGroupSeparator }
