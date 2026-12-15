<script lang="ts" module>
  export interface RoadmapSwatchProps {
    /** The roadmap's own colour, `#rrggbb`; `null` shows a theme colour instead. */
    colour: string | null
  }
</script>

<script lang="ts">
  import { isHexColour } from "@/domain/roadmap/colour"
  import { cn } from "@/lib/utils"

  /**
   * A roadmap's colour as a decorative strip: never text, never behind text, and never
   * the only thing that says something, so a sheet colour cannot break contrast in either
   * theme (ADR-009). The value is checked here as well, since it is data from the
   * spreadsheet and goes into a style.
   */
  const { colour }: RoadmapSwatchProps = $props()

  const own = $derived(colour !== null && isHexColour(colour))
  const bg = $derived(own ? colour : null)
  const barClasses = $derived(
    cn(
      // The edge keeps a colour close to the card's in view.
      "w-1.5 shrink-0 self-stretch rounded-full ring-1 ring-border ring-inset",
      // Without a colour of its own, the strip is a decorative neutral.
      !own && "bg-border",
    ),
  )
</script>

<!-- eslint-disable-next-line no-restricted-syntax -- ADR-010's data-colour exception: the roadmap's own colour (ADR-009), checked above -->
<span aria-hidden="true" class={barClasses} style:background-color={bg}></span>
