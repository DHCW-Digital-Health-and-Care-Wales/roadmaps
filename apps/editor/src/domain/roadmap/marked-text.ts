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
 * Two texts as one, its words marked. A word both keep in the same order is never marked,
 * whatever happened to the punctuation around it. Neighbouring words replaced together
 * are one removed run and one added, so a rewritten phrase reads as one change.
 */
export function markedWords(before: string, after: string): MarkedText[] {
  if (before === after) {
    return before === "" ? [] : [{ mark: "same", text: after }]
  }
  const runs: { mark: Mark; text: string }[] = []
  const add = (mark: Mark, segments: readonly string[]) => {
    const text = segments.join("")
    if (text === "") return
    const last = runs.at(-1)
    if (last?.mark === mark) last.text += text
    else runs.push({ mark, text })
  }

  const older = segmentsOf(before)
  const newer = segmentsOf(after)
  // The words both keep, then the end of both texts.
  const kept = [
    ...commonPairs(older.words, newer.words, ({ word }) => word),
    [{ at: older.all.length }, { at: newer.all.length }],
  ] as const
  let olderEnd = 0
  let newerEnd = 0
  for (const [was, is] of kept) {
    const removed = older.all.slice(olderEnd, was.at)
    const added = newer.all.slice(newerEnd, is.at)
    // What both have at either end isn't part of the change.
    const lead = sharedAtStart(removed, added)
    const trail = sharedAtStart(
      removed.slice(lead).reverse(),
      added.slice(lead).reverse(),
    )
    add("same", added.slice(0, lead))
    add("removed", removed.slice(lead, removed.length - trail))
    add("added", added.slice(lead, added.length - trail))
    add("same", added.slice(added.length - trail))
    add("same", newer.all.slice(is.at, is.at + 1))
    olderEnd = was.at + 1
    newerEnd = is.at + 1
  }
  return runs
}

/**
 * Two outlines as one. A line is the same only under the same line, or under one that
 * replaced it, which holds some of its lines; any other is removed or added, with those
 * nested under it.
 */
export function markedLines(
  before: readonly DetailLine[],
  after: readonly DetailLine[],
): MarkedLine[] {
  const older = branchesOf(before)
  const newer = branchesOf(after)
  const lines: MarkedLine[] = []
  const addAll = (mark: Mark, { line, nested }: Branch) => {
    lines.push(...[line, ...nested].map((each) => ({ ...each, mark })))
  }
  const addReplaced = (
    removed: readonly Branch[],
    added: readonly Branch[],
  ) => {
    let next = 0
    for (const was of removed) {
      const texts = new Set(was.nested.map(({ text }) => text))
      const at = added.findIndex(
        ({ nested }, index) =>
          index >= next && nested.some(({ text }) => texts.has(text)),
      )
      const is = added[at]
      if (is === undefined) {
        addAll("removed", was)
        continue
      }
      for (const each of added.slice(next, at)) addAll("added", each)
      lines.push({ ...was.line, mark: "removed" })
      lines.push({ ...is.line, mark: "added" })
      lines.push(...markedLines(was.nested, is.nested))
      next = at + 1
    }
    for (const each of added.slice(next)) addAll("added", each)
  }
  let olderEnd = 0
  let newerEnd = 0
  for (const [was, is] of commonPairs(older, newer, ({ line }) => line.text)) {
    addReplaced(older.slice(olderEnd, was.at), newer.slice(newerEnd, is.at))
    lines.push({ ...is.line, mark: "same" })
    lines.push(...markedLines(was.nested, is.nested))
    olderEnd = was.at + 1
    newerEnd = is.at + 1
  }
  addReplaced(older.slice(olderEnd), newer.slice(newerEnd))
  return lines
}

/** A line of an outline with those nested under it, and its place among its siblings. */
interface Branch {
  readonly line: DetailLine
  readonly nested: DetailLine[]
  readonly at: number
}

function branchesOf(lines: readonly DetailLine[]): Branch[] {
  const branches: Branch[] = []
  for (const line of lines) {
    const last = branches.at(-1)
    if (last && line.level > last.line.level) last.nested.push(line)
    else branches.push({ line, nested: [], at: branches.length })
  }
  return branches
}

/** Unicode's word boundaries, which keep "don’t", "i’r" and "3.5" whole. */
const WORDS = new Intl.Segmenter("en", { granularity: "word" })

/** A text cut at its word boundaries, and its words alone, each with its place in that. */
function segmentsOf(text: string) {
  const segments = [...WORDS.segment(text)]
  return {
    all: segments.map(({ segment }) => segment),
    words: segments.flatMap(({ segment, isWordLike }, at) =>
      isWordLike === true ? [{ word: segment, at }] : [],
    ),
  }
}

/** How many entries two lists start with in common. */
function sharedAtStart(a: readonly string[], b: readonly string[]): number {
  const end = a.findIndex((entry, at) => entry !== b[at])
  return end < 0 ? a.length : end
}

/** The longest run of entries two lists hold in the same order, told apart by `keyOf`. */
function commonPairs<Entry>(
  older: readonly Entry[],
  newer: readonly Entry[],
  keyOf: (entry: Entry) => string,
): (readonly [Entry, Entry])[] {
  const a = older.map(keyOf)
  const b = newer.map(keyOf)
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
  const pairs: (readonly [Entry, Entry])[] = []
  let i = 0
  let j = 0
  for (;;) {
    const was = older[i]
    const is = newer[j]
    if (was === undefined || is === undefined) return pairs
    if (a[i] === b[j]) {
      pairs.push([was, is])
      i += 1
      j += 1
    } else if (from(i + 1, j) >= from(i, j + 1)) i += 1
    else j += 1
  }
}
