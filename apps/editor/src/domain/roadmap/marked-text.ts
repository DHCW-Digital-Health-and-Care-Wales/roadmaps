/**
 * What to mark where a text or an outline differs between two versions (STY-285 S3):
 * what was removed, what was added and what both hold, in reading order.
 */

import type { DetailLine } from "./item-details"

type Mark = "same" | "removed" | "added"

/**
 * A run of a text's words, with the white space and punctuation among them. The runs not
 * `added` join to the older text exactly, and those not `removed` to the newer.
 */
export interface MarkedText {
  readonly mark: Mark
  readonly text: string
}

export interface MarkedLine extends DetailLine {
  readonly mark: Mark
}

/**
 * Two texts as one, its words marked. Neighbouring words replaced together are one
 * removed run and one added, so a rewritten phrase reads as one change.
 */
export function markedWords(before: string, after: string): MarkedText[] {
  if (before === after)
    return before === "" ? [] : [{ mark: "same", text: after }]
  const runs: { mark: Mark; text: string }[] = []
  const add = (mark: Mark, text: string) => {
    if (text === "") return
    const last = runs.at(-1)
    if (last?.mark === mark) last.text += text
    else runs.push({ mark, text })
  }

  const older = wordsOf(before)
  const newer = wordsOf(after)
  let olderEnd = 0
  let newerEnd = 0
  /** Adds what lies between the last word both keep and the next, at these indexes. */
  const addUntil = (olderIndex: number, newerIndex: number) => {
    let removed = before.slice(olderEnd, olderIndex)
    let added = after.slice(newerEnd, newerIndex)
    // White space that both have at either end isn't part of the change.
    const lead = sharedSpace(removed, added, /^\s*/)
    removed = removed.slice(lead.length)
    added = added.slice(lead.length)
    const trail = sharedSpace(removed, added, /\s*$/)
    add("same", lead)
    add("removed", removed.slice(0, removed.length - trail.length))
    add("added", added.slice(0, added.length - trail.length))
    add("same", trail)
  }
  for (const [olderAt, newerAt] of commonPairs(
    older.map(({ segment }) => segment),
    newer.map(({ segment }) => segment),
  )) {
    const was = older[olderAt]
    const is = newer[newerAt]
    if (!was || !is) continue
    addUntil(was.index, is.index)
    add("same", is.segment)
    olderEnd = was.index + was.segment.length
    newerEnd = is.index + is.segment.length
  }
  addUntil(before.length, after.length)
  return runs
}

/** Two outlines as one: a line whose text or level changed is removed, then added. */
export function markedLines(
  before: readonly DetailLine[],
  after: readonly DetailLine[],
): MarkedLine[] {
  const key = ({ level, text }: DetailLine) => `${String(level)} ${text}`
  const mark = (lines: readonly DetailLine[], as: Mark) =>
    lines.map((line) => ({ ...line, mark: as }))
  let olderEnd = 0
  let newerEnd = 0
  const marked = commonPairs(before.map(key), after.map(key)).flatMap(
    ([olderAt, newerAt]) => {
      const lines = [
        ...mark(before.slice(olderEnd, olderAt), "removed"),
        ...mark(after.slice(newerEnd, newerAt), "added"),
        ...mark(after.slice(newerAt, newerAt + 1), "same"),
      ]
      olderEnd = olderAt + 1
      newerEnd = newerAt + 1
      return lines
    },
  )
  return [
    ...marked,
    ...mark(before.slice(olderEnd), "removed"),
    ...mark(after.slice(newerEnd), "added"),
  ]
}

/** Unicode's word boundaries, which keep "don’t", "i’r" and "3.5" whole. */
const WORDS = new Intl.Segmenter("en", { granularity: "word" })

/** A text's words and punctuation marks, each with where it starts. */
function wordsOf(text: string): Intl.SegmentData[] {
  return [...WORDS.segment(text)].filter(({ segment }) => segment.trim() !== "")
}

/** The white space `at` one end of both texts, where it is the same. */
function sharedSpace(a: string, b: string, at: RegExp): string {
  const space = at.exec(a)?.[0] ?? ""
  return space === at.exec(b)?.[0] ? space : ""
}

/** The longest run of entries two lists hold in the same order, as pairs of indexes. */
function commonPairs(
  a: readonly string[],
  b: readonly string[],
): [number, number][] {
  // `longest[i * width + j]`: how many entries `a` from `i` and `b` from `j` share.
  const width = b.length + 1
  const longest = new Uint16Array((a.length + 1) * width)
  const from = (i: number, j: number) => longest[i * width + j] ?? 0
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      longest[i * width + j] =
        a[i] === b[j]
          ? from(i + 1, j + 1) + 1
          : Math.max(from(i + 1, j), from(i, j + 1))
    }
  }
  const pairs: [number, number][] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      pairs.push([i, j])
      i += 1
      j += 1
    } else if (from(i + 1, j) >= from(i, j + 1)) i += 1
    else j += 1
  }
  return pairs
}
