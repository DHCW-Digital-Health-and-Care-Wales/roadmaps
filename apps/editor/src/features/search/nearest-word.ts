import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import { searchKey } from "@/features/roadmaps/searchable-text"

import { type EntryText, isOnScreen, type SearchEntry } from "./search-entry"
import { holds, partsIn, type SearchQuery, wholeWords } from "./search-query"

interface NearestWord {
  /** As the roadmaps spell it, in lower case. */
  word: string
  /** The language of the text it is from, as `EntryText` has it. */
  language: ContentLanguage | null
  /** What was typed, with `word` in place of the one it is near. */
  search: string
}

/** How many letters may differ: two of a three-letter word's would leave nothing like it. */
function reachOf(key: string): number {
  if (key.length < 3) return 0
  return key.length === 3 ? 1 : 2
}

/**
 * How many letters must be added, dropped, changed or swapped with the next to make `a`
 * into `b`.
 */
function lettersApart(a: string, b: string): number {
  let before: number[] = []
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const swapped = a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]
      next.push(
        Math.min(
          (next[j - 1] ?? 0) + 1,
          (row[j] ?? 0) + 1,
          (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
          swapped ? (before[j - 2] ?? 0) + 1 : Infinity,
        ),
      )
    }
    before = row
    row = next
  }
  return row[b.length] ?? 0
}

/** A word of the entries: the first text to hold it, on screen if any is. */
interface KnownWord {
  text: EntryText
  /** Whether an English text holds it, that one or another. */
  english: boolean
}

/** Each word of `entries`, folded. */
function wordsOf(
  entries: readonly SearchEntry<unknown>[],
  language: ContentLanguage,
): Map<string, KnownWord> {
  const words = new Map<string, KnownWord>()
  for (const text of entries.flatMap((entry) => entry.texts)) {
    const onScreen = isOnScreen(text, language)
    const english = text.language === "en"
    for (const word of text.words) {
      const known = words.get(word)
      if (!known) words.set(word, { text, english })
      else {
        known.english ||= english
        if (onScreen && !isOnScreen(known.text, language)) known.text = text
      }
    }
  }
  return words
}

/** The word of `words` nearest to `key`; of equals, the first on screen. */
function nearestTo(
  key: string,
  words: ReadonlyMap<string, KnownWord>,
  language: ContentLanguage,
): { word: string; text: EntryText } | null {
  const reach = reachOf(key)
  let nearest: { word: string; text: EntryText } | null = null
  // Counted in half letters, so that being off screen only parts equals.
  let least = reach * 2 + 2
  for (const [word, { text }] of words) {
    if (Math.abs(word.length - key.length) > reach) continue
    const apart =
      lettersApart(key, word) * 2 + (isOnScreen(text, language) ? 0 : 1)
    if (apart >= least) continue
    least = apart
    nearest = { word, text }
  }
  return nearest
}

/**
 * For a search that finds nothing, the word of `entries` a letter or two from the first
 * typed word that none of them holds and that has one (STY-325 S6).
 */
export function nearestWord(
  entries: readonly SearchEntry<unknown>[],
  { typed, typedWords }: SearchQuery,
  language: ContentLanguage,
): NearestWord | null {
  const words = wordsOf(entries, language)
  const known = [...words].map(([folded, { english }]) => ({
    folded,
    language: english ? ("en" as const) : null,
  }))
  for (const { word: wrong, at, term } of typedWords) {
    if (known.some((word) => holds(word, term))) continue
    const nearest = nearestTo(searchKey(wrong), words, language)
    if (!nearest) continue
    const { text } = nearest
    const part = partsIn(text, [[wholeWords(nearest.word)]])[0]
    const word = text.text.slice(part?.start, part?.end).toLowerCase()
    const rest = typed.slice(at + wrong.length)
    return {
      word,
      language: text.language,
      search: typed.slice(0, at) + word + rest,
    }
  }
  return null
}
