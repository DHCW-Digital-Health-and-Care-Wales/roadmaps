import type { FoundPart } from "@/features/roadmaps/searchable-text"

/** About how much of a long text a result shows, and of it, how much before the match. */
const SHOWN_LENGTH = 120
const SHOWN_BEFORE = 40

export interface Excerpt {
  text: string
  /** The parts found that it holds, as they fall in it. */
  parts: FoundPart[]
}

/**
 * The words around the first part of `text` found, as a result shows them: a short text
 * whole, a long one cut between words with "…" where it goes on. Every part that falls in
 * it is kept, the first always whole.
 */
export function excerptOf(text: string, parts: readonly FoundPart[]): Excerpt {
  const first = parts[0] ?? { start: 0, end: 0 }
  if (text.length <= SHOWN_LENGTH) return { text, parts: [...parts] }

  const earliest = Math.max(0, first.start - SHOWN_BEFORE)
  const latest = Math.min(
    text.length,
    Math.max(earliest + SHOWN_LENGTH, first.end),
  )
  // To the next space after the earliest place, and back to the last before the latest.
  const start =
    earliest === 0
      ? 0
      : Math.min(first.start, earliest + after(text.slice(earliest)))
  const space = text.slice(0, latest + 1).search(/\s\S*$/u)
  const end =
    latest === text.length ? latest : space >= first.end ? space : latest
  const opening = start > 0 ? "…" : ""
  const shift = opening.length - start
  return {
    text: `${opening}${text.slice(start, end)}${end < text.length ? "…" : ""}`,
    parts: parts
      .filter((part) => part.start >= start && part.end <= end)
      .map((part) => ({ start: part.start + shift, end: part.end + shift })),
  }
}

/** Where the first word to start in `text` starts. */
function after(text: string): number {
  const space = /\s+/u.exec(text)
  return space ? space.index + space[0].length : text.length
}
