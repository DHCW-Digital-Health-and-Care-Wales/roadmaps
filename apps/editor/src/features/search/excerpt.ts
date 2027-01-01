import { type FoundPart, searchKey } from "@/features/roadmaps/searchable-text"

/** About how much of a long text a result shows around a match, and how much before it. */
const SHOWN_LENGTH = 120
const SHOWN_BEFORE = 40

export interface Excerpt {
  text: string
  /** The parts found that it holds, as they fall in it. */
  parts: FoundPart[]
}

/**
 * The words around what a search found in `text`, as a result shows them: a short text
 * whole, a long one cut between words, with "…" where it goes on. It goes on to a later
 * part only for words it doesn't show yet, so that every word found is in it.
 */
export function excerptOf(text: string, parts: readonly FoundPart[]): Excerpt {
  if (text.length <= SHOWN_LENGTH) return { text, parts: [...parts] }

  const shown: Excerpt = { text: "", parts: [] }
  for (const { start, end } of stretchesShown(text, parts)) {
    if (start > 0 && shown.text === "") shown.text = "…"
    const shift = shown.text.length - start
    shown.parts.push(
      ...parts
        .filter((part) => part.start >= start && part.end <= end)
        .map((part) => ({ start: part.start + shift, end: part.end + shift })),
    )
    shown.text += text.slice(start, end)
    // Before another stretch as well, so the words on each side are seen to be apart.
    if (end < text.length) shown.text += "…"
  }
  return shown
}

/** The stretches of `text` that between them show each word of `parts`, in order and apart. */
function stretchesShown(
  text: string,
  parts: readonly FoundPart[],
): FoundPart[] {
  const stretches: FoundPart[] = []
  const words = new Set<string>()
  for (const part of parts) {
    const last = stretches.at(-1)
    const word = searchKey(text.slice(part.start, part.end))
    if (last && part.end <= last.end) words.add(word)
    if (words.has(word)) continue
    words.add(word)
    const around = stretchAround(text, part)
    if (last && around.start <= last.end) last.end = around.end
    else stretches.push(around)
  }
  return stretches
}

/** Where a stretch of `text` around `part`, which it holds whole, starts and ends. */
function stretchAround(text: string, part: FoundPart): FoundPart {
  const earliest = Math.max(0, part.start - SHOWN_BEFORE)
  const latest = Math.min(
    text.length,
    Math.max(earliest + SHOWN_LENGTH, part.end),
  )
  // To the next space after the earliest place, and back to the last before the latest.
  const start =
    earliest === 0
      ? 0
      : Math.min(part.start, earliest + after(text.slice(earliest)))
  const space = text.slice(0, latest + 1).search(/\s\S*$/u)
  const end =
    latest === text.length ? latest : space >= part.end ? space : latest
  return { start, end }
}

/** Where the first word to start in `text` starts. */
function after(text: string): number {
  const space = /\s+/u.exec(text)
  return space ? space.index + space[0].length : text.length
}
