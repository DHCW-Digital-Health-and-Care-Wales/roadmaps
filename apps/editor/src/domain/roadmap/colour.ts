const HEX_COLOUR = /^#[0-9a-f]{6}$/

/**
 * Whether `value` is a colour as the domain holds one: lower-case `#rrggbb` (ADR-009). A
 * roadmap's or family's colour in any other form is shown as none.
 */
export function isHexColour(value: string): boolean {
  return HEX_COLOUR.test(value)
}
