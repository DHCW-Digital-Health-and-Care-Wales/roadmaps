/**
 * An entry's name in a tenant's shared lists (ADR-013, ADR-014): the rules every list's
 * share, as the API holds them.
 */

import { collapseWhiteSpace, isVisibleText } from "@/lib/text"

import { tooLong } from "./field-length"
import { CONTENT_LANGUAGES, type LocalisedText } from "./localised-text"

/** The most code points an entry's name may hold in either language, as the API bounds it. */
export const LIST_NAME_MAX_LENGTH = 300

/** What can be wrong with a name that isn't blank, whichever its language (CHO-080). */
type NameTextProblem = "too-long" | "invisible-character"

/**
 * Why an entry's names can't be saved, by language. Only its English must be given, and
 * must be its own.
 */
export interface ListNameProblems {
  en?: "blank" | NameTextProblem | "taken"
  cy?: NameTextProblem
}

/**
 * `typed` as it would be saved, trimmed and each run of white space one space as the API
 * keeps it (CHO-077), and what is wrong with it. `stored` is the name of the entry being
 * changed: a language left as it was keeps its stored text and is not checked (CHO-080
 * D5). `taken` tells whether another entry has an English name. `maxLength` bounds a text
 * shorter than a name.
 */
export function checkListName(
  typed: LocalisedText,
  stored: LocalisedText | undefined,
  taken: (en: string) => boolean,
  maxLength = LIST_NAME_MAX_LENGTH,
): { name: LocalisedText; problems: ListNameProblems } {
  const en = checkedText(typed.en, stored?.en)
  const cy = checkedText(typed.cy, stored?.cy)
  const problems: ListNameProblems = {}
  if (en.changed) {
    const problem =
      en.text === ""
        ? "blank"
        : (textProblem(en.text, maxLength) ?? (taken(en.text) ? "taken" : null))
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
 * Whether an entry other than `ownId` has the English name `en`, as the API tells names
 * apart: by case alone, so "Môn" may stand beside "Mon". A first check over the entries
 * as last read, retired ones too, as they keep their names; the API has the last word.
 */
export function englishNameListed(
  en: string,
  entries: readonly { readonly id: string; readonly name: LocalisedText }[],
  ownId?: string,
): boolean {
  const folded = collapseWhiteSpace(en).toLowerCase()
  return entries.some(
    ({ id, name }) => id !== ownId && name.en.trim().toLowerCase() === folded,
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
