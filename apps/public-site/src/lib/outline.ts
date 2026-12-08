/** The deepest `level` an outline line has, as the canonical details text allows. */
export const MAX_OUTLINE_LEVEL = 2

/** A written line's level: the hyphens leading it, before `settleLevels` settles it. */
export const levelOf = (line: string) => /^-*/.exec(line)?.[0].length ?? 0

/**
 * Levels as an outline holds them (ADR-015, _STY-135 to STY-138 amendments_), read as
 * the editor reads written details (`shownLevels`): each line one level under the last
 * line before it written shallower, so lines written alike stay siblings however deep,
 * and none deeper than `MAX_OUTLINE_LEVEL`.
 */
export function settleLevels(levels: readonly number[]): number[] {
  // The levels, as written, of the lines the next one could nest under.
  const open: number[] = []
  return levels.map((level) => {
    while (open.length > 0 && (open[open.length - 1] ?? 0) >= level) open.pop()
    open.push(level)
    return Math.min(open.length - 1, MAX_OUTLINE_LEVEL)
  })
}
