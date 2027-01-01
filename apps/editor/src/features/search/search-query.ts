import {
  type FoundPart,
  partFrom,
  type SearchableText,
  searchKey,
} from "@/features/roadmaps/searchable-text"

import type { EntryText } from "./search-entry"

/** A spelling to look for, folded, and whether it must start or end a word. */
interface Spelling {
  key: string
  startsWord: boolean
  endsWord: boolean
  /** Whether it is English, so not to be looked for in a Welsh text or a name. */
  english?: boolean
}

const IN_WORD = /[\p{L}\p{N}]/u

/** A spelling of whole words: an edge of punctuation has no word to start or end. */
export function wholeWords(key: string, endsWord = true): Spelling {
  return {
    key,
    startsWord: IN_WORD.test(key[0] ?? ""),
    endsWord: endsWord && IN_WORD.test(key.at(-1) ?? ""),
  }
}

/** A word or phrase to look for, by any of its spellings. */
export type SearchTerm = readonly Spelling[]

/** A word as typed, where it starts in the search, and the term it is alone. */
interface TypedWord {
  word: string
  at: number
  term: SearchTerm
}

/** What was typed, as a search reads it (STY-325 S2, S3). */
export interface SearchQuery {
  /** What a result must hold, every one. */
  terms: readonly SearchTerm[]
  /** What no result may hold. */
  without: readonly SearchTerm[]
  /** What was typed for that alone, as `-word`, to keep once the rest is replaced. */
  typedWithout: string
  /** All it looks for as one text, `withoutPunctuation`, to compare with a title so. */
  whole: Spelling
  /** The search as typed, and each word it looks for. */
  typed: string
  typedWords: readonly TypedWord[]
}

/** The longest search an address or a box holds: as long as the longest title. */
export const MAX_SEARCH_LENGTH = 300

/** A word of fewer letters is found only where a word starts: "art" is not in "chart". */
const FOUND_INSIDE_FROM = 4

/** How an English word's singular or plural is spelt from the other ("s", "ies", "es"). */
const OTHER_NUMBER: readonly (readonly [RegExp, string])[] = [
  [/(.[^s])s$/u, "$1"],
  [/'s$/u, ""],
  [/ies$/u, "y"],
  [/([^aeiou])y$/u, "$1ies"],
  [/(..s|x|z|ch|sh)es$/u, "$1"],
]

/** Words, some Welsh, that are no plural but without their "s" are an English word. */
const NOT_PLURAL = new Set("agos bys his it's its news nos".split(" "))

/** The punctuation (or "+", "|"…) round a word or phrase. */
const EDGES = /^[\p{P}\p{Sm}]+|[\p{P}\p{Sm}]+$/gu

/** Folded text without the punctuation round each word or on its own. */
export function withoutPunctuation(folded: string): string {
  return folded
    .split(" ")
    .map((word) => word.replace(EDGES, ""))
    .filter((word) => word !== "")
    .join(" ")
}

/**
 * A word, without the punctuation round it, or none where that is all there is. Its
 * singular or plural counts only as a whole word, so "teams" doesn't find "teamwork", and
 * in English: without their "s", "PAS" is the Welsh "pa" and "Evans" another name.
 */
function wordTerm(typed: string): SearchTerm | null {
  const key = withoutPunctuation(searchKey(typed))
  if (key === "") return null
  const others = NOT_PLURAL.has(key)
    ? []
    : OTHER_NUMBER.filter(([ending]) => ending.test(key))
  return [
    key.length < FOUND_INSIDE_FROM
      ? wholeWords(key, false)
      : { key, startsWord: false, endsWord: false },
    ...others.map(([ending, other]) => ({
      ...wholeWords(key.replace(ending, other)),
      english: true,
    })),
  ]
}

/** A phrase of whole words. One whose quote isn't closed may still be being typed. */
function phraseTerm(typed: string, closed: boolean): SearchTerm | null {
  const key = searchKey(typed).replace(EDGES, "").trim()
  return key === "" ? null : [wholeWords(key, closed)]
}

/** A word or phrase as typed, without its quotes or "-", and where it starts. */
interface Typed {
  text: string
  at: number
  quote: "none" | "open" | "closed"
  leftOut: boolean
}

/**
 * A quoted phrase, its last quote perhaps missing and punctuation before it ignored, or a
 * word; either after a "-", which may itself be in brackets.
 */
const TYPED = /[([{]*(-?)(?:[\p{P}\p{Sm}]*?"([^"]*)("?)|(\S+))/gu

/** A phone's keyboard types curly quotes. Nothing else moves. */
export const withStraightQuotes = (typed: string): string =>
  typed.replace(/[\u201c\u201d]/gu, '"')

function readTyped(typed: string): Typed[] {
  return [...withStraightQuotes(typed).matchAll(TYPED)].map((match) => {
    const [whole, minus, phrase, closing, word = ""] = match
    const leftOut = minus !== ""
    if (phrase === undefined) {
      const at = match.index + whole.length - word.length
      return { text: word, at, quote: "none", leftOut }
    }
    const at = match.index + whole.indexOf('"') + 1
    const quote = closing === "" ? "open" : "closed"
    return { text: phrase, at, quote, leftOut }
  })
}

function termOf(text: string, quote: Typed["quote"]): SearchTerm | null {
  return quote === "none"
    ? wordTerm(text)
    : phraseTerm(text, quote === "closed")
}

/** Each word of what was typed, as a term alone. */
function typedWordsOf({ text, at, quote }: Typed): TypedWord[] {
  const words = [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)]
  return words.map(({ 0: word, index }, place) => {
    // Any but the last is whole: "care" in `"care pl`, and "follow" in "follow-up".
    const isLast = place === words.length - 1
    const term = termOf(word, isLast ? quote : "closed")
    return { word, at: at + index, term: term ?? [] }
  })
}

/** Reads a search as typed: words, `"an exact phrase"` and `-word`. Nothing is an error. */
export function parseSearch(typed: string): SearchQuery {
  const all = readTyped(typed).flatMap((each) => {
    const term = termOf(each.text, each.quote)
    return term ? [{ ...each, term }] : []
  })
  const wanted = all.filter(({ leftOut }) => !leftOut)
  const leftOut = all.filter((each) => each.leftOut)
  const whole = searchKey(wanted.map(({ text }) => text).join(" "))
  return {
    terms: wanted.map(({ term }) => term),
    without: leftOut.map(({ term }) => term),
    typedWithout: leftOut
      .map(({ text, quote }) =>
        quote === "none"
          ? `-${text}`
          : // An open one may end part-way through a word, and is the last.
            `-"${text}${quote === "closed" ? '"' : ""}`,
      )
      .join(" "),
    whole: wholeWords(
      withoutPunctuation(whole),
      wanted.at(-1)?.quote === "closed",
    ),
    typed,
    typedWords: wanted.flatMap(typedWordsOf),
  }
}

/** Whether `typed` looks for anything, or leaves anything out. */
export function isSearch(typed: string): boolean {
  const { terms, without } = parseSearch(typed)
  return terms.length > 0 || without.length > 0
}

/** The words to search for in what was typed: none, where it looks for nothing. */
export const wordsIn = (typed: string): string =>
  isSearch(typed) ? typed.trim() : ""

/** Where `folded` next holds a spelling from `from`, or -1. */
export function nextAt(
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

/** A folded text to look in, and its language. */
type ReadText = Pick<EntryText, "folded" | "language">

function mayHold({ language }: ReadText, { english }: Spelling): boolean {
  return !english || language === "en"
}

export function holds(text: ReadText, term: SearchTerm): boolean {
  return term.some(
    (spelling) =>
      mayHold(text, spelling) && nextAt(text.folded, spelling, 0) >= 0,
  )
}

/** `parts` in order, overlapping ones as one. */
export function joined(parts: readonly FoundPart[]): FoundPart[] {
  const merged: FoundPart[] = []
  for (const part of parts.toSorted((a, b) => a.start - b.start)) {
    const last = merged.at(-1)
    if (last && part.start < last.end) last.end = Math.max(last.end, part.end)
    else merged.push({ ...part })
  }
  return merged
}

/** Every part of `text` that any of `terms` finds, in order, overlapping ones as one. */
export function partsIn(
  text: SearchableText & ReadText,
  terms: readonly SearchTerm[],
): FoundPart[] {
  const found: FoundPart[] = []
  for (const spelling of terms.flat()) {
    if (!mayHold(text, spelling)) continue
    let start = nextAt(text.folded, spelling, 0)
    while (start >= 0) {
      found.push({ start, end: start + spelling.key.length })
      start = nextAt(text.folded, spelling, start + 1)
    }
  }
  return joined(found).map(({ start, end }) => partFrom(text, start, end))
}
