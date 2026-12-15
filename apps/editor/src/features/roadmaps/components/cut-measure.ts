/** Between a field's parts, an item's tags: as drawn, and as measured. */
export const PART_SEPARATOR = ", "

/** A field shows this many lines before it is cut (STY-066). */
const CUT_LINES = 3

/** The line-clamp class of each number of lines a detail may be cut to. */
const CLAMPS = [
  undefined,
  "line-clamp-1",
  "line-clamp-2",
  "line-clamp-3",
] as const

/** The element's line height in pixels, or none while it cannot be measured. */
function lineHeightOf(element: HTMLElement): number | undefined {
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight)
  // `normal`, or nothing to measure: the field shows whole.
  return Number.isNaN(lineHeight) ? undefined : lineHeight
}

/**
 * Whether a text's content, shown whole, takes more than three of its lines as drawn.
 * Read from `scrollHeight`, which holds the whole content however much of it the cut
 * hides, so the answer is the same cut or open and the control never changes it.
 */
export function textRunsPastCut(element: HTMLElement): boolean {
  const lineHeight = lineHeightOf(element)
  return (
    lineHeight !== undefined &&
    element.scrollHeight > lineHeight * (CUT_LINES + 0.5)
  )
}

/**
 * How a list of details is cut, one digit for each detail in the order it is drawn, the
 * nested ones after the one above them: the lines its own text may show, or 0 for all of
 * them. Empty when the list takes three lines or fewer. A detail the third line falls
 * within is cut to the lines that are left, so its ellipsis is on that line; one the
 * line falls after is shown whole, or hidden by the list's own height, and gains none.
 */
export function detailCuts(list: HTMLElement): string {
  const lineHeight = lineHeightOf(list)
  if (lineHeight === undefined) return ""
  const lines = [...list.querySelectorAll<HTMLElement>("[data-detail]")].map(
    (detail) => Math.round(detail.scrollHeight / lineHeight),
  )
  if (lines.reduce((total, count) => total + count, 0) <= CUT_LINES) return ""
  let shown = 0
  return lines
    .map((count) => {
      const left = CUT_LINES - shown
      shown += count
      return count > left && left > 0 ? left : 0
    })
    .join("")
}

/** The line-clamp class of the detail at `index`, from `detailCuts`' digits. */
export function clampOf(cuts: string, index: number): string | undefined {
  return CLAMPS[Number(cuts[index] ?? 0)]
}
