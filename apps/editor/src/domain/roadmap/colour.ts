const HEX_COLOUR = /^#[0-9a-f]{6}$/

/** Whether `value` is a colour as the domain holds one: lower-case `#rrggbb` (ADR-009). */
export function isHexColour(value: string): boolean {
  return HEX_COLOUR.test(value)
}

/** A colour in CIELAB, where distances come near to what people see. */
interface Lab {
  /** 0 (black) to 100 (white). */
  lightness: number
  /** Green to red. */
  a: number
  /** Blue to yellow. */
  b: number
}

/** One sRGB channel of `colour`, from its two digits at `start`, as linear light. */
function linearChannel(colour: string, start: number): number {
  const channel = Number.parseInt(colour.slice(start, start + 2), 16) / 255
  return channel <= 0.040_45
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4
}

/** `colour`, a hex colour, in CIELAB under sRGB's own white (D65). */
function toLab(colour: string): Lab {
  const red = linearChannel(colour, 1)
  const green = linearChannel(colour, 3)
  const blue = linearChannel(colour, 5)
  const curve = (value: number) =>
    value > 216 / 24_389 ? Math.cbrt(value) : ((24_389 / 27) * value + 16) / 116
  const x = curve(
    (0.412_456_4 * red + 0.357_576_1 * green + 0.180_437_5 * blue) / 0.950_47,
  )
  const y = curve(0.212_672_9 * red + 0.715_152_2 * green + 0.072_175 * blue)
  const z = curve(
    (0.019_333_9 * red + 0.119_192 * green + 0.950_304_1 * blue) / 1.088_83,
  )
  return { lightness: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) }
}

/** Whether a dark mark stands out more than a white one on `colour`, a hex colour. */
export function isLightColour(colour: string): boolean {
  return toLab(colour).lightness > 55
}

const DEGREES = Math.PI / 180

/** The angle of a hue, in degrees from 0 to 360. */
function hueAngle(a: number, b: number): number {
  return (Math.atan2(b, a) / DEGREES + 360) % 360
}

/** How far a vivid colour of chroma `chroma` is into CIEDE2000's correction for blues. */
function vividness(chroma: number): number {
  return Math.sqrt(chroma ** 7 / (chroma ** 7 + 25 ** 7))
}

/**
 * How different two hex colours look, by CIEDE2000: 0 for the same colour, about 1 for a
 * difference just noticed side by side, 100 for black and white. After Sharma, Wu and
 * Dalal (2005), whose data it was checked against: each of `deltaL`, `deltaC` and `deltaH`
 * is already divided by its weight, and `rotation` is the paper's R_T.
 */
export function colourDifference(one: string, other: string): number {
  const first = toLab(one)
  const second = toLab(other)

  const meanChroma =
    (Math.hypot(first.a, first.b) + Math.hypot(second.a, second.b)) / 2
  const stretch = 1 + 0.5 * (1 - vividness(meanChroma))
  const firstA = first.a * stretch
  const secondA = second.a * stretch
  const firstChroma = Math.hypot(firstA, first.b)
  const secondChroma = Math.hypot(secondA, second.b)
  const firstHue = hueAngle(firstA, first.b)
  const secondHue = hueAngle(secondA, second.b)

  // The shorter way round from one hue to the other, and the hue midway along it. A grey
  // has no hue: its chroma of 0 leaves no hue difference, whatever its angle.
  const turn = ((secondHue - firstHue + 540) % 360) - 180
  const hue = (firstHue + turn / 2 + 360) % 360
  const lightness = (first.lightness + second.lightness) / 2
  const chroma = (firstChroma + secondChroma) / 2

  const t =
    1 -
    0.17 * Math.cos((hue - 30) * DEGREES) +
    0.24 * Math.cos(2 * hue * DEGREES) +
    0.32 * Math.cos((3 * hue + 6) * DEGREES) -
    0.2 * Math.cos((4 * hue - 63) * DEGREES)
  const fromMiddle = (lightness - 50) ** 2
  const deltaL =
    (second.lightness - first.lightness) /
    (1 + (0.015 * fromMiddle) / Math.sqrt(20 + fromMiddle))
  const deltaC = (secondChroma - firstChroma) / (1 + 0.045 * chroma)
  const deltaH =
    (2 *
      Math.sqrt(firstChroma * secondChroma) *
      Math.sin((turn / 2) * DEGREES)) /
    (1 + 0.015 * chroma * t)
  const rotation =
    -2 *
    vividness(chroma) *
    Math.sin(60 * Math.exp(-(((hue - 275) / 25) ** 2)) * DEGREES)
  return Math.sqrt(
    deltaL ** 2 + deltaC ** 2 + deltaH ** 2 + rotation * deltaC * deltaH,
  )
}
