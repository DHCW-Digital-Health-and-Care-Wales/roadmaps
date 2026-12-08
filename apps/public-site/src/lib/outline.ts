/** The deepest `level` an outline line has, as the canonical details text allows. */
export const MAX_OUTLINE_LEVEL = 2

/**
 * Levels as an outline holds them (ADR-015, _STY-135 to STY-138 amendments_): the first
 * line at level 0, and each line at most one level deeper than the line before it and
 * no deeper than `MAX_OUTLINE_LEVEL`, any deeper line pulled up.
 */
export function settleLevels(levels: readonly number[]): number[] {
  const settled: number[] = []
  for (const level of levels) {
    const previous = settled[settled.length - 1] ?? -1
    settled.push(Math.min(level, previous + 1, MAX_OUTLINE_LEVEL))
  }
  return settled
}
