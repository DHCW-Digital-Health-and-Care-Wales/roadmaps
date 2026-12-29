import type { ComparedField } from "@/domain/roadmap/compared-fields"
import type { MarkedText } from "@/domain/roadmap/marked-text"

/** One of the two versions compared, as it is shown beside the other. */
export type VersionSide = "older" | "newer"

/** What a comparison marks that the version on a side doesn't have. */
const MARKED_ELSEWHERE = { older: "added", newer: "removed" } as const

/** Whether the version on `side` has any of a field's words, lines or names. */
export function isOn(field: ComparedField, side: VersionSide): boolean {
  return fieldOn(field, side) !== null
}

/**
 * A field as the version on `side` has it, with only its own words marked: the removed
 * ones on the older, the added ones on the newer. `null` where it has none of the field.
 */
export function fieldOn(
  field: ComparedField,
  side: VersionSide,
): ComparedField | null {
  const elsewhere = MARKED_ELSEWHERE[side]
  switch (field.field) {
    case "details": {
      const lines = field.lines.filter(({ mark }) => mark !== elsewhere)
      return lines.length > 0 ? { ...field, lines } : null
    }
    case "tags":
    case "organisations": {
      const own = { ...field, [elsewhere]: [] }
      const names = own.same.length + own.removed.length + own.added.length
      return names > 0 ? own : null
    }
    case "family":
    case "category": {
      const other = side === "older" ? "after" : "before"
      const own = field.changed ? { ...field, [other]: null } : field
      return own.before || own.after ? own : null
    }
    default: {
      const words = wordsOn(field.words, side)
      return words.length > 0 ? { ...field, words } : null
    }
  }
}

/**
 * A text as the version on `side` has it, its own words marked. A line break it alone has
 * is shown by a sign, then still breaks its line: `MarkedWords` does so for an added one.
 */
export function wordsOn(
  words: readonly MarkedText[],
  side: VersionSide,
): MarkedText[] {
  return words
    .filter(({ mark }) => mark !== MARKED_ELSEWHERE[side])
    .flatMap((run) =>
      run.mark === "removed" &&
      run.text.trim() === "" &&
      run.text.includes("\n")
        ? [run, { mark: "same" as const, text: run.text }]
        : run,
    )
}
