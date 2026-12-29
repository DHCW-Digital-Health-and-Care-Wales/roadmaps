import { cva, type VariantProps } from "class-variance-authority"

import { isHexColour } from "@/domain/roadmap/colour"
import { cn } from "@/lib/utils"

const stripClasses =
  "w-1.5 shrink-0 self-stretch rounded-full ring-1 ring-inset"

const swatchVariants = cva("forced-color-adjust-none", {
  variants: {
    variant: {
      /** Beside a name on a page, card or form, outlined so a pale colour stays distinct. */
      strip: [stripClasses, "ring-border"],
      /** The same on navy, in both themes, outlined so a dark colour does (STY-277). */
      navigation: [stripClasses, "ring-header-border"],
      /**
       * A colour to choose: it fills its label, showing the state of the `peer` before it.
       * Uses `peer-focus` rather than `peer-focus-visible` because WebKit drops
       * `:focus-visible` when arrow keys move between native radio buttons (DEF-084).
       */
      tile: "absolute inset-0 rounded-lg border border-input peer-checked:ring-2 peer-checked:ring-foreground peer-checked:ring-offset-2 peer-checked:ring-offset-popover peer-focus:focus-ring",
    },
    /** Without a colour of its own, a swatch is a decorative neutral. */
    neutral: { true: "bg-border", false: "" },
  },
  compoundVariants: [
    { variant: "navigation", neutral: true, class: "bg-header-border" },
  ],
  defaultVariants: { variant: "strip" },
})

export interface RoadmapSwatchProps extends Pick<
  VariantProps<typeof swatchVariants>,
  "variant"
> {
  /** The colour from the data, `#rrggbb`; `null` shows a theme colour instead. */
  colour: string | null
}

/**
 * A roadmap's or family's colour, as decoration: never text, never behind text, and never
 * the only thing that says something, so a colour from the data cannot break contrast in
 * either theme (ADR-009); a `tile` may lie behind a tick or a dot (ADR-010, STY-277). It
 * keeps its colour in forced colours, being nothing without it. The value is checked here
 * as well, since it is data and goes into a style.
 */
export function RoadmapSwatch({ colour, variant }: RoadmapSwatchProps) {
  const own = colour !== null && isHexColour(colour)
  return (
    <span
      aria-hidden="true"
      data-slot="roadmap-swatch"
      className={cn(swatchVariants({ variant, neutral: !own }))}
      // eslint-disable-next-line no-restricted-syntax -- ADR-010's data-colour exception: a roadmap's or family's colour, or one offered for a family, checked above
      style={own ? { backgroundColor: colour } : undefined}
    />
  )
}
