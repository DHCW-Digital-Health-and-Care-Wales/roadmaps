/**
 * The colours a family is offered (STY-277), in the groups they are shown in, each named
 * in `roadmaps.families.form.palette`. They are data, not the theme: a family keeps the
 * colour it was given, so a new release of DHCW's design system changes none of them.
 */
export const FAMILY_PALETTE = [
  {
    /** DHCW's own, as its design system's tokens have them (1.8.0). */
    group: "dhcw",
    colours: [
      { name: "dhcwNavy", colour: "#1b365d" },
      { name: "dhcwBlue", colour: "#004281" },
      { name: "nhsBlue", colour: "#005eb8" },
      { name: "brightBlue", colour: "#337ec6" },
      { name: "slate", colour: "#4c6272" },
      { name: "grey", colour: "#afb8bf" },
      { name: "violet", colour: "#330072" },
      { name: "plum", colour: "#7c2855" },
      { name: "darkRed", colour: "#902419" },
      { name: "red", colour: "#d5281b" },
      { name: "bronze", colour: "#554318" },
      { name: "gold", colour: "#aa8630" },
      { name: "amber", colour: "#f5bb6b" },
      { name: "green", colour: "#007f3b" },
      { name: "darkGreen", colour: "#004c23" },
      { name: "darkTeal", colour: "#00524d" },
    ],
  },
  {
    /** Three tones of each hue DHCW gives its tags, set apart from those and each other. */
    group: "more",
    colours: [
      { name: "clay", colour: "#8d574f" },
      { name: "rust", colour: "#954f00" },
      { name: "olive", colour: "#756800" },
      { name: "moss", colour: "#436a00" },
      { name: "teal", colour: "#047c71" },
      { name: "petrol", colour: "#037993" },
      { name: "purple", colour: "#6b5393" },
      { name: "mulberry", colour: "#955877" },
      { name: "coral", colour: "#d16c67" },
      { name: "orange", colour: "#ce762e" },
      { name: "lime", colour: "#929906" },
      { name: "leafGreen", colour: "#58a44f" },
      { name: "turquoise", colour: "#06a599" },
      { name: "cyan", colour: "#01a0d1" },
      { name: "amethyst", colour: "#9a78d3" },
      { name: "pink", colour: "#d2689e" },
      { name: "salmon", colour: "#fca297" },
      { name: "sand", colour: "#d3b49e" },
      { name: "straw", colour: "#c7c179" },
      { name: "paleGreen", colour: "#99cf96" },
      { name: "aqua", colour: "#6ed5cd" },
      { name: "sky", colour: "#7dcff7" },
      { name: "lilac", colour: "#c3aff0" },
      { name: "rose", colour: "#eaa5c5" },
    ],
  },
] as const

export type PaletteColour = (typeof FAMILY_PALETTE)[number]["colours"][number]

/** The offered colour that `colour` is, or `undefined` for a custom one. */
export function paletteColour(colour: string): PaletteColour | undefined {
  return FAMILY_PALETTE.flatMap<PaletteColour>(({ colours }) => colours).find(
    (offered) => offered.colour === colour,
  )
}
