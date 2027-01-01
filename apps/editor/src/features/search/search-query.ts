import {
  type FoldedText,
  type FoundPart,
  partFrom,
  searchKey,
} from "@/features/roadmaps/find-name"

/** A spelling to look for, folded, and whether it must start or end a word. */
interface Spelling {
  key: string
  startsWord: boolean
  endsWord: boolean
}

const IN_WORD = /[\p{L}\p{N}]/u

/** A spelling of whole words: an edge of punctuation has no word to start or end. */
function wholeWords(key: string, endsWord = true): Spelling {
  return {
    key,
    startsWord: IN_WORD.test(key[0] ?? ""),
    endsWord: endsWord && IN_WORD.test(key.at(-1) ?? ""),
  }
}

/** A word or phrase to look for, by any of its spellings. */
export type SearchTerm = readonly Spelling[]

/** What was typed, as a search reads it (STY-325 S2, S3). */
export interface SearchQuery {
  /** What a result must hold, every one. */
  terms: readonly SearchTerm[]
  /** What no result may hold. */
  without: readonly SearchTerm[]
  /** All it looks for as one text, folded, to compare with a whole title. */
  whole: string
  /** The words of `terms` as typed, to find one misspelt. */
  typedWords: readonly string[]
}

/** A word of fewer letters is found only where a word starts: "art" is not in "chart". */
const FOUND_INSIDE_FROM = 4

/** How an English word's singular or plural is spelt from the other ("s", "ies", "es"). */
const OTHER_NUMBER: readonly (readonly [RegExp, string])[] = [
  [/(.[^s])s$/u, "$1"],
  [/ies$/u, "y"],
  [/([^aeiou])y$/u, "$1ies"],
  [/(ss|x|z|ch|sh)es$/u, "$1"],
]

/**
 * A word, without the punctuation round it, or none where that is all there is. Its
 * singular or plural counts only as a whole word, so "news" doesn't find "newborn".
 */
export function wordTerm(typed: string): SearchTerm | null {
  const key = searchKey(typed).replace(/^\p{P}+|\p{P}+$/gu, "")
  if (key === "") return null
  const others = OTHER_NUMBER.filter(([ending]) => ending.test(key))
  return [
    key.length < FOUND_INSIDE_FROM
      ? wholeWords(key, false)
      : { key, startsWord: false, endsWord: false },
    ...others.map(([ending, other]) => wholeWords(key.replace(ending, other))),
  ]
}

/** A phrase of whole words. One whose quote isn't closed may still be being typed. */
function phraseTerm(typed: string, closed: boolean): SearchTerm | null {
  const key = searchKey(typed)
  return key === "" ? null : [wholeWords(key, closed)]
}

/** A quoted phrase, its last quote perhaps missing, or a word; either after a "-". */
const TYPED_TERM = /(-?)(?:"([^"]*)("?)|(\S+))/gu

/** Reads a search as typed: words, `"an exact phrase"` and `-word`. Nothing is an error. */
export function parseSearch(typed: string): SearchQuery {
  const terms: SearchTerm[] = []
  const without: SearchTerm[] = []
  const wanted: string[] = []
  // A phone's keyboard types curly quotes.
  for (const match of typed
    .replace(/[\u201c\u201d]/gu, '"')
    .matchAll(TYPED_TERM)) {
    const [, minus, phrase, closing, word = ""] = match
    const term =
      phrase === undefined ? wordTerm(word) : phraseTerm(phrase, closing !== "")
    if (!minus) wanted.push(phrase ?? word)
    if (term) (minus ? without : terms).push(term)
  }
  const whole = wanted.join(" ")
  return {
    terms,
    without,
    whole: searchKey(whole),
    typedWords: whole.match(/[\p{L}\p{M}]+/gu) ?? [],
  }
}

/** Where `folded` next holds a spelling from `from`, or -1. */
function nextAt(
  folded: string,
  { key, startsWord, endsWord }: Spelling,
  from: number,
): number {
  let at = folded.indexOf(key, from)
  while (
    at >= 0 &&
    ((startsWord && IN_WORD.test(folded[at - 1] ?? "")) ||
      (endsWord && IN_WORD.test(folded[at + key.length] ?? "")))
  ) {
    at = folded.indexOf(key, at + 1)
  }
  return at
}

export function holds({ folded }: FoldedText, term: SearchTerm): boolean {
  return term.some((spelling) => nextAt(folded, spelling, 0) >= 0)
}

/** Every part of `text` that any of `terms` finds, in order, overlapping ones as one. */
export function partsIn(
  text: FoldedText,
  terms: readonly SearchTerm[],
): FoundPart[] {
  const found: FoundPart[] = []
  for (const spelling of terms.flat()) {
    let end = 0
    for (;;) {
      const start = nextAt(text.folded, spelling, end)
      if (start < 0) break
      end = start + spelling.key.length
      found.push({ start, end })
    }
  }
  const merged: FoundPart[] = []
  for (const part of found.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1)
    if (last && part.start < last.end) last.end = Math.max(last.end, part.end)
    else merged.push(part)
  }
  return merged.map(({ start, end }) => partFrom(text, start, end))
}
