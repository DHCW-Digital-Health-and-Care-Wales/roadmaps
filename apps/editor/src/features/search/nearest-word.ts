import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import { partFrom, searchKey } from "@/features/roadmaps/find-name"

import { isOnScreen } from "./search"
import type { EntryText, SearchEntry } from "./search-entry"
import { holds, type SearchQuery, wordTerm } from "./search-query"

interface NearestWord {
  /** The word it stands in for, as typed. */
  typed: string
  /** As the roadmaps spell it, in lower case. */
  word: string
  /** The language of the text it is from, as `EntryText` has it. */
  language: ContentLanguage | null
}

/** How many letters may differ: two of a short word's would make it another word. */
function reachOf(key: string): number {
  if (key.length < 3) return 0
  return key.length < 5 ? 1 : 2
}

/** How many letters must be added, dropped or changed to make `a` into `b`. */
function lettersApart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) {
      next.push(
        Math.min(
          (next[j - 1] ?? 0) + 1,
          (row[j] ?? 0) + 1,
          (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      )
    }
    row = next
  }
  return row[b.length] ?? 0
}

/**
 * `key` cut into one more piece than the letters that may differ, so that a word that near
 * holds at least one piece unchanged. Looking for those is several times quicker than
 * reading every word.
 */
function piecesOf(key: string, reach: number): string[] {
  const cut = (piece: number) => Math.floor((piece * key.length) / (reach + 1))
  return Array.from({ length: reach + 1 }, (_, piece) =>
    key.slice(cut(piece), cut(piece + 1)),
  )
}

const LETTER = /\p{L}/u

/** Where each word of `folded` that holds any of `pieces` starts and ends. */
function* wordsHolding(folded: string, pieces: readonly string[]) {
  for (const piece of pieces) {
    let at = folded.indexOf(piece)
    while (at >= 0) {
      let start = at
      let end = at + piece.length
      while (LETTER.test(folded[start - 1] ?? "")) start -= 1
      while (LETTER.test(folded[end] ?? "")) end += 1
      yield { start, end }
      at = folded.indexOf(piece, end)
    }
  }
}

/** The word in `texts` nearest to `typed`; of equals, the first on screen. */
function nearestIn(
  texts: readonly EntryText[],
  typed: string,
  language: ContentLanguage,
): NearestWord | null {
  const key = searchKey(typed)
  const reach = reachOf(key)
  if (reach === 0) return null
  const pieces = piecesOf(key, reach)
  const known = new Map<string, number>()
  const lettersTo = (word: string) => {
    const letters = known.get(word) ?? lettersApart(key, word)
    known.set(word, letters)
    return letters
  }
  let nearest: { text: EntryText; start: number; end: number } | undefined
  // Counted in half letters, so that being off screen only parts equals.
  let least = reach * 2 + 2
  for (const text of texts) {
    const offScreen = isOnScreen(text, language) ? 0 : 1
    for (const { start, end } of wordsHolding(text.folded, pieces)) {
      if (Math.abs(end - start - key.length) > reach) continue
      const apart = lettersTo(text.folded.slice(start, end)) * 2 + offScreen
      if (apart >= least) continue
      least = apart
      nearest = { text, start, end }
    }
  }
  if (!nearest) return null
  const { text } = nearest
  const { start, end } = partFrom(text, nearest.start, nearest.end)
  return {
    typed,
    word: text.text.slice(start, end).toLowerCase(),
    language: text.language,
  }
}

/**
 * For a search that finds nothing, the word of `entries` a letter or two from the first
 * typed word that none of them holds and that has one (STY-325 S6).
 */
export function nearestWord(
  entries: readonly SearchEntry<unknown>[],
  { typedWords }: SearchQuery,
  language: ContentLanguage,
): NearestWord | null {
  const texts = entries.flatMap((entry) => entry.texts)
  for (const typed of typedWords) {
    const term = wordTerm(typed)
    if (!term || texts.some((text) => holds(text, term))) continue
    const nearest = nearestIn(texts, typed, language)
    if (nearest) return nearest
  }
  return null
}
