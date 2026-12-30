/** Marks what shares the strip's row, for `fitsOnStrip` to add up. */
export const STRIP_PART = { "data-strip-part": "" } as const

/** Whether everything marked `STRIP_PART` in a `PaperStrip`'s row fits on it at once. */
export function fitsOnStrip(row: HTMLElement): boolean {
  const { columnGap, paddingLeft, paddingRight } = getComputedStyle(row)
  const px = (length: string) => Number.parseFloat(length) || 0
  const parts = [...row.querySelectorAll<HTMLElement>("[data-strip-part]")]
  const wide = parts.reduce((sum, { offsetWidth }) => sum + offsetWidth, 0)
  return (
    wide +
      (parts.length - 1) * px(columnGap) +
      px(paddingLeft) +
      px(paddingRight) <=
    row.clientWidth
  )
}
