/**
 * The entries of a category or organisation list that can still be newly chosen, in its
 * order: every one but the retired, which only what already has them keeps (STY-271).
 */
export function activeEntries<
  Entry extends { readonly retiredAt: string | null },
>(entries: readonly Entry[]): Entry[] {
  return entries.filter(({ retiredAt }) => retiredAt === null)
}
