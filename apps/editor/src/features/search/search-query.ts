import {
  type SearchableText,
  type FoundPart,
  partFrom,
  searchKey,
} from "@/features/roadmaps/searchable-text"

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
  /** All it looks for as one text, `withoutPunctuation`, to compare with a title so. */
  whole: string
  /** The search as typed, and where in it each word it looks for starts. */
  typed: string
  typedWords: readonly { word: string; at: number }[]
}

/** A word of fewer letters is found only where a word starts: "art" is not in "chart". */
const FOUND_INSIDE_FROM = 4

/** How an English word's singular or plural is spelt from the other ("s", "ies", "es"). */
const OTHER_NUMBER: readonly (readonly [RegExp, string])[] = [
  [/(.[^s])s$/u, "$1"],
  [/'s$/u, ""],
  [/ies$/u, "y"],
  [/([^aeiou])y$/u, "$1ies"],
  [/(ss|.us|x|z|ch|sh)es$/u, "$1"],
]

/** Words, English and Welsh, that are no plural but without their "s" are another word. */
const NOT_PLURAL = new Set(
  "agos bys dewis ers it's its llais lles maes mis news nos pwys".split(" "),
)

/** Folded text without the punctuation (or "+", "|"…) round each word or on its own. */
export function withoutPunctuation(folded: string): string {
  return folded
    .split(" ")
    .map((word) => word.replace(/^[\p{P}\p{Sm}]+|[\p{P}\p{Sm}]+$/gu, ""))
    .filter((word) => word !== "")
    .join(" ")
}

/**
 * A word, without the punctuation round it, or none where that is all there is. Its
 * singular or plural counts only as a whole word, so "news" doesn't find "newborn".
 */
export function wordTerm(typed: string): SearchTerm | null {
  const key = withoutPunctuation(searchKey(typed))
  if (key === "") return null
  const others = NOT_PLURAL.has(key)
    ? []
    : OTHER_NUMBER.filter(([ending]) => ending.test(key))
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

/**
 * A quoted phrase, its last quote perhaps missing and punctuation before it ignored, or a
 * word; either after a "-".
 */
const TYPED_TERM = /(-?)(?:[\p{P}\p{Sm}]*?"([^"]*)("?)|(\S+))/gu

/** Reads a search as typed: words, `"an exact phrase"` and `-word`. Nothing is an error. */
export function parseSearch(typed: string): SearchQuery {
  const terms: SearchTerm[] = []
  const without: SearchTerm[] = []
  const wanted: string[] = []
  const typedWords: { word: string; at: number }[] = []
  // A phone's keyboard types curly quotes.
  const straight = typed.replace(/[\u201c\u201d]/gu, '"')
  for (const match of straight.matchAll(TYPED_TERM)) {
    const [whole, minus, phrase, closing, word = ""] = match
    const term =
      phrase === undefined ? wordTerm(word) : phraseTerm(phrase, closing !== "")
    if (term) (minus ? without : terms).push(term)
    if (minus) continue
    wanted.push(phrase ?? word)
    for (const { 0: letters, index } of whole.matchAll(
      /[\p{L}\p{M}\p{N}]+/gu,
    )) {
      typedWords.push({ word: letters, at: match.index + index })
    }
  }
  return {
    terms,
    without,
    whole: withoutPunctuation(searchKey(wanted.join(" "))),
    typed,
    typedWords,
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

export function holds(
  { folded }: Pick<SearchableText, "folded">,
  term: SearchTerm,
): boolean {
  return term.some((spelling) => nextAt(folded, spelling, 0) >= 0)
}

/** Every part of `text` that any of `terms` finds, in order, overlapping ones as one. */
export function partsIn(
  text: SearchableText,
  terms: readonly SearchTerm[],
): FoundPart[] {
  const found: FoundPart[] = []
  for (const spelling of terms.flat()) {
    let start = nextAt(text.folded, spelling, 0)
    while (start >= 0) {
      found.push({ start, end: start + spelling.key.length })
      start = nextAt(text.folded, spelling, start + 1)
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
