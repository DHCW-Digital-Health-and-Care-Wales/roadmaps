const HEX_COLOUR = /^#[0-9a-f]{6}$/

/** Whether `value` is a colour as the domain holds one: lower-case `#rrggbb` (ADR-009). */
export function isHexColour(value: string): boolean {
  return HEX_COLOUR.test(value)
}
