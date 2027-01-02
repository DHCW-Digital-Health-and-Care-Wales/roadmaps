import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { FoundPart } from "@/features/roadmaps/searchable-text"

import { type EntryText, isOnScreen, type SearchEntry } from "./search-entry"
import {
  holds,
  nextAt,
  partsIn,
  type SearchQuery,
  type SearchTerm,
  withoutPunctuation,
} from "./search-query"

/** Why a result was found: a text that holds some of the search, and where. */
export interface SearchMatch extends Pick<
  EntryText,
  "field" | "language" | "text"
> {
  /** Each part of `text` to mark, in order and apart. */
  parts: readonly FoundPart[]
}

/** Each of a result's matches that its title, on screen in `shownIn`, doesn't show. */
export function matchesBesideTitle(
  matches: readonly SearchMatch[],
  shownIn: ContentLanguage,
): SearchMatch[] {
  return matches.filter(
    ({ field, language }) => field !== "title" || language !== shownIn,
  )
}

export interface SearchResult<T> {
  subject: T
  /**
   * The text that matched best, then any others it takes to account for every word. Empty
   * for a search that only leaves words out.
   */
  matches: readonly SearchMatch[]
}

/** How well a text that holds some of the search matches it (S4): the lowest is best. */
function rankOf(
  text: EntryText,
  { whole }: SearchQuery,
  language: ContentLanguage,
): number {
  let rank = 3
  if (text.field === "tags") rank = 4
  else if (text.field === "title" || text.field === "name") {
    const title = withoutPunctuation(text.folded)
    if (title === whole.key) rank = 0
    else rank = nextAt(title, whole, 0) === 0 ? 1 : 2
  }
  return rank * 2 + (isOnScreen(text, language) ? 0 : 1)
}

/** A text that holds some of the search, and which of its terms. */
interface Holder {
  text: EntryText
  rank: number
  terms: readonly SearchTerm[]
}

/**
 * The same field's text on screen, where that holds as much as a title off screen that
 * ranks higher: "Hospital data" for "data", though its Welsh starts with the word.
 */
function shownInstead(
  { text, terms }: Holder,
  holders: readonly Holder[],
  language: ContentLanguage,
): EntryText {
  if (isOnScreen(text, language)) return text
  const shown = holders.find(
    (holder) =>
      holder.text.field === text.field &&
      isOnScreen(holder.text, language) &&
      terms.every((term) => holder.terms.includes(term)),
  )
  return shown?.text ?? text
}

/**
 * The best texts, best first, that between them hold every term; `null` where a term is in
 * none. Each is the best there is for the terms left, so the last one's rank is that of the
 * entry's weakest word: an item that needs its tag to be found ranks by the tag.
 */
function bestTexts(
  { texts }: SearchEntry<unknown>,
  query: SearchQuery,
  language: ContentLanguage,
): Holder[] | null {
  const { terms } = query
  if (!terms.every((term) => texts.some((text) => holds(text, term)))) {
    return null
  }
  const holders = texts.flatMap((text) => {
    const held = terms.filter((term) => holds(text, term))
    return held.length > 0
      ? [{ text, rank: rankOf(text, query, language), terms: held }]
      : []
  })
  const chosen: Holder[] = []
  let left = terms
  while (left.length > 0) {
    const wanted = left
    const heldBy = (holder: Holder) =>
      wanted.filter((term) => holder.terms.includes(term)).length
    const best = holders
      .filter((holder) => heldBy(holder) > 0)
      .reduce((a, b) =>
        b.rank < a.rank || (b.rank === a.rank && heldBy(b) > heldBy(a)) ? b : a,
      )
    chosen.push({ ...best, text: shownInstead(best, holders, language) })
    left = left.filter((term) => !best.terms.includes(term))
  }
  return chosen
}

/**
 * The entries of one kind that a search finds, best first (STY-325): each holds every term
 * in some text, in either language, and nothing left out. Equals keep the order given, so
 * pass them in the order they are listed. A blank search finds nothing.
 */
export function search<T>(
  entries: readonly SearchEntry<T>[],
  query: SearchQuery,
  language: ContentLanguage,
): SearchResult<T>[] {
  const { terms, without } = query
  if (terms.length === 0 && without.length === 0) return []
  return entries
    .flatMap((entry) => {
      const leftOut = without.some((term) =>
        entry.texts.some((text) => holds(text, term)),
      )
      const best = leftOut ? null : bestTexts(entry, query, language)
      return best ? [{ entry, best, rank: best.at(-1)?.rank ?? 0 }] : []
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ entry, best }) => ({
      subject: entry.subject,
      matches: best.map(({ text }) => ({
        field: text.field,
        language: text.language,
        text: text.text,
        parts: partsIn(text, terms),
      })),
    }))
}
