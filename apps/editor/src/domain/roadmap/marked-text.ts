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
  const add = (mark: Mark, segments: readonly Segment[]) => {
    const text = segments.map(({ segment }) => segment).join("")
    if (text === "") return
    const last = runs.at(-1)
    if (last?.mark === mark) last.text += text
    else runs.push({ mark, text })
  }
  for (const { removed, added, pair } of linedUp(
    [...WORDS.segment(before)],
    [...WORDS.segment(after)],
    (was, is) => (is.isWordLike === true && sameSegment(was, is) ? 1 : 0),
  )) {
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

type Segment = Pick<Intl.SegmentData, "segment" | "isWordLike">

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
 * all. `matchOf` says how well two match: 0 for a pair never made.
 */
function linedUp<Entry>(
  older: readonly Entry[],
  newer: readonly Entry[],
  matchOf: (was: Entry, is: Entry) => number,
): Stretch<Entry>[] {
  const from = bestMatches(older, newer, matchOf)
  const stretches: Stretch<Entry>[] = []
  let removed: Entry[] = []
  let added: Entry[] = []
  let i = 0
  let j = 0
  for (;;) {
    const was = older[i]
    const is = newer[j]
    if (was === undefined || is === undefined) break
    if (from(i, j) === from(i + 1, j)) {
      removed.push(was)
      i += 1
    } else if (from(i, j) === from(i, j + 1)) {
      added.push(is)
      j += 1
    } else {
      stretches.push({ removed, added, pair: { was, is } })
      removed = []
      added = []
      i += 1
      j += 1
    }
  }
  stretches.push({
    removed: [...removed, ...older.slice(i)],
    added: [...added, ...newer.slice(j)],
    pair: null,
  })
  return stretches
}

/** The most that `older` from `i` and `newer` from `j` can match by, for every two. */
function bestMatches<Entry>(
  older: readonly Entry[],
  newer: readonly Entry[],
  matchOf: (was: Entry, is: Entry) => number,
): (i: number, j: number) => number {
  const width = newer.length + 1
  const best = new Uint16Array((older.length + 1) * width)
  const from = (i: number, j: number) => best[i * width + j] ?? 0
  for (const [i, was] of [...older.entries()].reverse()) {
    for (let j = newer.length - 1; j >= 0; j -= 1) {
      const is = newer[j]
      const match = is === undefined ? 0 : matchOf(was, is)
      best[i * width + j] = Math.max(
        match > 0 ? match + from(i + 1, j + 1) : 0,
        from(i + 1, j),
        from(i, j + 1),
      )
    }
  }
  return from
}
