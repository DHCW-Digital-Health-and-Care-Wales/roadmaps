import { isHexColour } from "@/domain/roadmap/colour"
import { cn } from "@/lib/utils"

export interface RoadmapSwatchProps {
  /** The roadmap's own colour, `#rrggbb`; `null` shows a theme colour instead. */
  colour: string | null
  /**
   * Solid colour bar with no inset outline: used across API-mode navigation surfaces
   * on navy in both themes (`STY-189` D7, `STY-219` 2C5D), keeping card swatches outlined.
   */
  solid?: boolean | undefined
}

/**
 * A roadmap's colour as a decorative strip: never text, never behind text, and never the
 * only thing that says something, so a sheet colour cannot break contrast in either
 * theme (ADR-009). The value is checked here as well, since it is data from the
 * spreadsheet and goes into a style.
 */
export function RoadmapSwatch({ colour, solid = false }: RoadmapSwatchProps) {
  const own = colour !== null && isHexColour(colour)
  return (
    <span
      aria-hidden="true"
      data-slot="roadmap-swatch"
      className={cn(
        "w-1.5 shrink-0 self-stretch rounded-full",
        // Cards and forms keep a subtle inset ring so light colours stay distinct;
        // navigation on navy uses solid bars without outlines (STY-189 D7).
        !solid && "ring-1 ring-border ring-inset",
        // Without a colour of its own, the strip is a decorative neutral: on navy
        // navigation `--header-border` stays light grey in both themes.
        !own && (solid ? "bg-header-border" : "bg-border"),
      )}
      // eslint-disable-next-line no-restricted-syntax -- ADR-010's data-colour exception: the roadmap's own colour (ADR-009), checked above
      style={own ? { backgroundColor: colour } : undefined}
    />
  )
}
