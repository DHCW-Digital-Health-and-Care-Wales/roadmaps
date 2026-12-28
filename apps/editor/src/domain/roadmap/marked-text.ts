/**
 * What to mark where a text or an outline differs between two versions (STY-285 S3):
 * what was removed, what was added and what both hold, in reading order.
 */

import type { DetailLine } from "./item-details"

export type Mark = "same" | "removed" | "added"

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
 * Two texts as one, its words marked. A word both keep in the same order is never marked
 * for a change to the punctuation around it. Neighbouring words replaced together
 * are one removed run and one added, so a rewritten phrase reads as one change. In texts
 * too long to weigh up mark by mark (`MOST_PAIRS`), so is the punctuation among them.
 */
export function markedWords(before: string, after: string): MarkedText[] {
  if (before === after) {
    return before === "" ? [] : [{ mark: "same", text: after }]
  }
  const runs: { mark: Mark; text: string }[] = []
  const add = (mark: Mark, segments: readonly Segment[]) => {
    const text = segments.map(({ segment }) => segment).join("")
    if (text === "") return
    const last = runs.at(-1)
    if (last?.mark === mark) last.text += text
    else runs.push({ mark, text })
  }
  const older = [...WORDS.segment(before)]
  const newer = [...WORDS.segment(after)]
  const stretches =
    older.length * newer.length > MOST_PAIRS
      ? linedUpByWord(older, newer)
      : linedUpBySegment(older, newer)
  for (const { removed, added, pair } of stretches) {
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
    if (pair) add("same", [pair.is])
  }
  return runs
}

/**
 * How many pairs to weigh up at most, so that no text can hold up the page. In the longest
 * field, 4,000 characters, ordinary prose has about half as many pairs of words, spaces
 * and marks. Two of nothing but words of one letter, with a space between, have this many
 * pairs of words: up to 2,000 in each, and a mark after the last.
 */
const MOST_PAIRS = 2_001 ** 2

type Segment = Pick<Intl.SegmentData, "segment" | "isWordLike">

function linedUpBySegment(
  older: readonly Segment[],
  newer: readonly Segment[],
): Stretch<Segment>[] {
  // One word outweighs all the punctuation and line breaks, which settle a tie. A space
  // counts for nothing, so words replaced together stay together.
  const wordWeight = older.length + 1
  const weightOf = ({ segment, isWordLike }: Segment) => {
    if (isWordLike === true) return wordWeight
    return segment === " " ? 0 : 1
  }
  return linedUp(older, newer, (was, is) =>
    sameSegment(was, is) ? weightOf(is) : 0,
  )
}

/** Lines up the words alone, each keeping what comes before it, so there are fewer pairs. */
function linedUpByWord(
  older: readonly Segment[],
  newer: readonly Segment[],
): Stretch<Segment>[] {
  const was = upToEachWord(older)
  const is = upToEachWord(newer)
  // Only a script written without spaces has as many words as this.
  if (was.length * is.length > MOST_PAIRS) {
    return [{ removed: older, added: newer, pair: null }]
  }
  return linedUp(was, is, (a, b) => (sameSegment(a.word, b.word) ? 1 : 0)).map(
    ({ removed, added, pair }) => ({
      removed: [...removed.flatMap(segmentsOf), ...(pair?.was.before ?? [])],
      added: [...added.flatMap(segmentsOf), ...(pair?.is.before ?? [])],
      pair: pair && { was: pair.was.word, is: pair.is.word },
    }),
  )
}

/** A word, or a text's last segment, with the spaces and marks before it. */
interface WordWithLead {
  readonly before: readonly Segment[]
  readonly word: Segment
}

function upToEachWord(segments: readonly Segment[]): WordWithLead[] {
  const words: WordWithLead[] = []
  let before: Segment[] = []
  for (const [at, segment] of segments.entries()) {
    if (segment.isWordLike === true || at === segments.length - 1) {
      words.push({ before, word: segment })
      before = []
    } else before.push(segment)
  }
  return words
}

function segmentsOf({ before, word }: WordWithLead): Segment[] {
  return [...before, word]
}

/** Unicode's word boundaries, which keep "don’t", "i’r" and "3.5" whole. */
const WORDS = new Intl.Segmenter("en", { granularity: "word" })

function sameSegment(a: Segment | undefined, b: Segment | undefined): boolean {
  return a?.segment === b?.segment
}

/** How many segments two lists start with in common. */
function sharedAtStart(a: readonly Segment[], b: readonly Segment[]): number {
  const end = a.findIndex((segment, at) => !sameSegment(segment, b[at]))
  return end < 0 ? a.length : end
}

/**
 * Two outlines as one. A line is the same only under the same line, or under the one that
 * replaced it, which is the one that keeps the most of its lines. Any other is removed or
 * added, with those nested under it.
 */
export function markedLines(
  before: readonly DetailLine[],
  after: readonly DetailLine[],
): MarkedLine[] {
  return linedUp(branchesOf(before), branchesOf(after), (was, is) =>
    was.line.text === is.line.text ? 1 + linesKept(was, is) : 0,
  ).flatMap(({ removed, added, pair }) => [
    ...linedUp(removed, added, linesKept).flatMap((stretch) => [
      ...stretch.removed.flatMap((branch) => marked("removed", branch)),
      ...stretch.added.flatMap((branch) => marked("added", branch)),
      ...(stretch.pair
        ? [
            { ...stretch.pair.was.line, mark: "removed" as const },
            { ...stretch.pair.is.line, mark: "added" as const },
            ...markedLines(stretch.pair.was.nested, stretch.pair.is.nested),
          ]
        : []),
    ]),
    ...(pair
      ? [
          { ...pair.is.line, mark: "same" as const },
          ...markedLines(pair.was.nested, pair.is.nested),
        ]
      : []),
  ])
}

/** A line of an outline with those nested under it. */
interface Branch {
  readonly line: DetailLine
  readonly nested: DetailLine[]
}

function branchesOf(lines: readonly DetailLine[]): Branch[] {
  const branches: Branch[] = []
  for (const line of lines) {
    const last = branches.at(-1)
    if (last && line.level > last.line.level) last.nested.push(line)
    else branches.push({ line, nested: [] })
  }
  return branches
}

function marked(mark: Mark, { line, nested }: Branch): MarkedLine[] {
  return [line, ...nested].map((each) => ({ ...each, mark }))
}

/** How many of the lines nested under `was` are the same under `is`. */
function linesKept(was: Branch, is: Branch): number {
  if (was.nested.length === 0 || is.nested.length === 0) return 0
  return markedLines(was.nested, is.nested).filter(
    ({ mark }) => mark === "same",
  ).length
}

/** What two lists hold up to an entry they share, or after the last they do. */
interface Stretch<Entry> {
  readonly removed: readonly Entry[]
  readonly added: readonly Entry[]
  readonly pair: { readonly was: Entry; readonly is: Entry } | null
}

/**
 * Two lists lined up in order, so that the entries paired match by as much as they can in
 * all, each time by the nearest pair that allows it. `matchOf` says how well two match: 0
 * for a pair never made.
 */
function linedUp<Entry>(
  older: readonly Entry[],
  newer: readonly Entry[],
  matchOf: (was: Entry, is: Entry) => number,
): Stretch<Entry>[] {
  const nextPair = nearestPairs(older, newer, matchOf)
  const stretches: Stretch<Entry>[] = []
  let i = 0
  let j = 0
  for (;;) {
    const [wasAt, isAt] = nextPair(i, j)
    const was = older[wasAt]
    const is = newer[isAt]
    const pair = was !== undefined && is !== undefined ? { was, is } : null
    stretches.push({
      removed: older.slice(i, wasAt),
      added: newer.slice(j, isAt),
      pair,
    })
    if (pair === null) return stretches
    i = wasAt + 1
    j = isAt + 1
  }
}

/**
 * Finds the next pair to make from any place in two lists, as its two indexes, or both
 * lists' ends where there is none.
 */
function nearestPairs<Entry>(
  older: readonly Entry[],
  newer: readonly Entry[],
  matchOf: (was: Entry, is: Entry) => number,
): (i: number, j: number) => readonly [number, number] {
  // For `older` from `i` and `newer` from `j`, at `i * width + j`: the most they can match
  // by, and whether pairing those two entries gives it.
  const width = newer.length + 1
  const best = new Uint32Array((older.length + 1) * width)
  const paired = new Uint8Array(best.length)
  const bestAt = (at: number) => best[at] ?? 0
  for (const [i, was] of [...older.entries()].reverse()) {
    for (let j = newer.length - 1; j >= 0; j -= 1) {
      const at = i * width + j
      const is = newer[j]
      const match = is === undefined ? 0 : matchOf(was, is)
      const withPair = match > 0 ? match + bestAt(at + width + 1) : 0
      best[at] = Math.max(withPair, bestAt(at + width), bestAt(at + 1))
      paired[at] = withPair > 0 && withPair === best[at] ? 1 : 0
    }
  }
  return (i, j) => {
    const most = bestAt(i * width + j)
    const furthest = older.length - i + newer.length - j
    for (let steps = 0; most > 0 && steps < furthest; steps += 1) {
      const last = Math.min(steps, older.length - 1 - i)
      for (
        let down = Math.max(0, steps - newer.length + 1 + j);
        down <= last;
        down += 1
      ) {
        const [wasAt, isAt] = [i + down, j + steps - down]
        const at = wasAt * width + isAt
        if (paired[at] === 1 && best[at] === most) return [wasAt, isAt]
      }
    }
    return [older.length, newer.length]
  }
}
