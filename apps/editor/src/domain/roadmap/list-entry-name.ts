/**
 * An entry's name in a tenant's shared lists (ADR-013, ADR-014): the rules every list's
 * share, as the API holds them.
 */

import { collapseWhiteSpace, isVisibleText } from "@/lib/text"

import { activeEntries } from "./active-entries"
import { tooLong } from "./field-length"
import { CONTENT_LANGUAGES, type LocalisedText } from "./localised-text"

/** The most code points an entry's name may hold in either language, as the API bounds it. */
export const LIST_NAME_MAX_LENGTH = 300

/** What can be wrong with a name that isn't blank, whichever its language (CHO-080). */
type NameTextProblem = "too-long" | "invisible-character"

/**
 * Another entry already has it. `taken-by-retired` when only a retired one does, which an
 * Admin could reinstate instead (STY-276).
 */
export type TakenProblem = "taken" | "taken-by-retired"

/**
 * Why an entry's names can't be saved, by language. Only its English must be given, and
 * must be its own; `Taken` is how a list says that it isn't.
 */
export interface ListNameProblems<Taken extends TakenProblem = TakenProblem> {
  en?: "blank" | NameTextProblem | Taken
  cy?: NameTextProblem
}

/**
 * `typed` as it would be saved, trimmed and each run of white space one space as the API
 * keeps it (CHO-077), and what is wrong with it. `stored` is the name of the entry being
 * changed: a language left as it was keeps its stored text and is not checked (CHO-080
 * D5). `takenBy` tells whether another entry has an English name. `maxLength` bounds a text
 * shorter than a name.
 */
export function checkListName<Taken extends TakenProblem>(
  typed: LocalisedText,
  stored: LocalisedText | undefined,
  takenBy: (en: string) => Taken | null,
  maxLength = LIST_NAME_MAX_LENGTH,
): { name: LocalisedText; problems: ListNameProblems<Taken> } {
  const en = checkedText(typed.en, stored?.en)
  const cy = checkedText(typed.cy, stored?.cy)
  const problems: ListNameProblems<Taken> = {}
  if (en.changed) {
    const problem =
      en.text === ""
        ? "blank"
        : (textProblem(en.text, maxLength) ?? takenBy(en.text))
    if (problem) problems.en = problem
  }
  if (cy.changed && cy.text !== "") {
    const problem = textProblem(cy.text, maxLength)
    if (problem) problems.cy = problem
  }
  return { name: { en: en.text, cy: cy.text }, problems }
}

/**
 * A name in one language as it would be saved, and whether that changes `stored`. One
 * typed as it is stored, outer spaces aside, does not, though checking collapses its inner
 * white space: a name stored before names were collapsed stays as it is until it is
 * renamed (CHO-077).
 */
function checkedText(
  typed: string,
  stored: string | undefined,
): { text: string; changed: boolean } {
  const text = collapseWhiteSpace(typed)
  if (stored !== undefined && [text, typed.trim()].includes(stored.trim())) {
    return { text: stored, changed: false }
  }
  return { text, changed: true }
}

function textProblem(text: string, maxLength: number): NameTextProblem | null {
  if (tooLong(text, maxLength)) return "too-long"
  return isVisibleText(text) ? null : "invisible-character"
}

/**
 * What `holders`, the entries that already have a name or an abbreviation, come to for
 * another that asks for it, or `null` with none.
 */
export function takenProblem(
  holders: readonly { readonly retiredAt: string | null }[],
): TakenProblem | null {
  if (holders.length === 0) return null
  return activeEntries(holders).length > 0 ? "taken" : "taken-by-retired"
}

/**
 * How an entry other than `ownId` has the English name `en`, or `null` if none has, as the
 * API tells names apart: by case alone, so "Môn" may stand beside "Mon". `entries` are
 * those last read, retired ones too, as they keep their names; the API has the last word.
 */
export function englishNameTaken(
  en: string,
  entries: readonly {
    readonly id: string
    readonly name: LocalisedText
    readonly retiredAt: string | null
  }[],
  ownId?: string,
): TakenProblem | null {
  const folded = collapseWhiteSpace(en).toLowerCase()
  return takenProblem(
    entries.filter(
      ({ id, name }) => id !== ownId && name.en.trim().toLowerCase() === folded,
    ),
  )
}

export function sameName(a: LocalisedText, b: LocalisedText): boolean {
  return CONTENT_LANGUAGES.every((language) => a[language] === b[language])
}

/**
 * What keeping a name's change comes to once someone else has changed the name too: the
 * languages `sent` changes from `base`, over `current`, so their change to the other
 * language is never undone (STY-248 D9).
 */
export function nameOver(
  current: LocalisedText,
  { base, sent }: { base: LocalisedText; sent: LocalisedText },
): LocalisedText {
  return {
    en: sent.en === base.en ? current.en : sent.en,
    cy: sent.cy === base.cy ? current.cy : sent.cy,
  }
}
