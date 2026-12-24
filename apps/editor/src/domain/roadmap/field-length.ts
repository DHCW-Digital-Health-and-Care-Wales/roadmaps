/**
 * How long a roadmap's and an item's text may be (STY-155 S2): the bounds the API's
 * database holds its columns to, in code points as PostgreSQL's `char_length` counts
 * them, of the text trimmed as an edit keeps it. Checked by every form in both data
 * sources, ahead of the move to the API (EPC-028); the API's refusal stays the backstop.
 * `tagNameProblem` judges a tag's name whole, by its length and then its characters.
 */

import { collapseWhiteSpace, isVisibleText } from "@/lib/text"

import {
  type EditableItemField,
  type ItemTextField,
  type RoadmapTextField,
  tagsOf,
} from "./roadmap-changes"

/** The most code points each of a roadmap's text fields may hold. */
export const ROADMAP_MAX_LENGTH: Readonly<Record<RoadmapTextField, number>> = {
  title: 300,
  statusLabel: 100,
  productLead: 200,
  vision: 2000,
  serviceDescription: 4000,
}

/**
 * The most code points each of an item's text fields may hold, its details as the one
 * value a form keeps them as (`detailsValue`: a hyphen per level, a line each).
 */
export const ITEM_MAX_LENGTH: Readonly<
  Record<ItemTextField | "details", number>
> = {
  title: 300,
  description: 4000,
  expectedOutcome: 2000,
  phase: 100,
  details: 8000,
}

/** The most code points one tag's name may hold. */
export const TAG_MAX_LENGTH = 100

/** The most code points an API save note may hold (STY-187 D10). */
export const NOTE_MAX_LENGTH = 1000

/**
 * Code-point count of `text` trimmed as stored (an emoji is one; a combining accent is
 * one of its own), matching PostgreSQL's `char_length`.
 */
export function trimmedLength(text: string): number {
  return Array.from(text.trim()).length
}

/**
 * Whether `text`, trimmed, holds more than `max` code points: an emoji is one, however
 * many UTF-16 code units it takes, and a combining accent is one of its own. Code
 * points, not graphemes, as PostgreSQL's `char_length` counts what the API stores.
 */
export function tooLong(text: string, max: number): boolean {
  return trimmedLength(text) > max
}

/** Whether any tag of `value`, a `tagsValue`, holds more than `TAG_MAX_LENGTH` code points. */
export function tagsTooLong(value: string): boolean {
  return tagsOf(value).some((tag) => tooLong(tag, TAG_MAX_LENGTH))
}

/**
 * Why `name`, not blank, can't be a new tag's or a tag's new name; `null` when it can. Its
 * length is judged first, as the API does, but trimmed like every other field's, where the
 * API collapses its inner white space before it counts (CHO-080).
 */
export function tagNameProblem(
  name: string,
): "too-long" | "invisible-character" | null {
  if (tooLong(name, TAG_MAX_LENGTH)) return "too-long"
  return isVisibleText(collapseWhiteSpace(name)) ? null : "invisible-character"
}

/**
 * Whether `value`, an item's `field` as a form gives it, is longer than the field may
 * hold: a tag each, details as one value. A placement or organisations, chosen from a
 * list, never is.
 */
export function itemValueTooLong(
  field: EditableItemField,
  value: string,
): boolean {
  switch (field) {
    case "placement":
    case "organisationIds":
      return false
    case "tags":
      return tagsTooLong(value)
    default:
      return tooLong(value, ITEM_MAX_LENGTH[field])
  }
}
