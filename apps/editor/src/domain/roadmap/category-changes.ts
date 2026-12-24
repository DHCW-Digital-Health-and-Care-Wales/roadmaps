import type { Category } from "./category"
import {
  checkListName,
  englishNameListed,
  nameOver,
  sameName,
  type ListNameProblems,
} from "./list-entry-name"
import type { LocalisedText } from "./localised-text"

/** A category's change, as confirmed: the category as read, and its new name. */
export interface CategoryEdit {
  /** The category as the page read it: its name is the change's base. */
  category: Category
  /** The new name, as `checkCategoryName` gives it. */
  name: LocalisedText
}

/**
 * A category's name changed by someone else since the page read it, in either language:
 * the API compares the two as one pair (STY-242 D9). `pending` is what keeping this
 * change comes to (`nameOver`).
 */
export interface CategoryConflict {
  pending: LocalisedText
  current: LocalisedText
}

/**
 * What adding or changing a category came to. Every outcome but `saved` and `unconfirmed`
 * wrote nothing.
 */
export type CategoryOutcome =
  /** The category, as the data source now holds it. */
  | { status: "saved"; category: Category }
  /** Another category has the English name, perhaps a retired one, which isn't listed. */
  | { status: "name-taken" }
  /** The tenant is at its limit of categories (CHO-082): of an addition alone. */
  | { status: "limit-reached" }
  /** Someone else changed the name: of a change alone, as is the next. */
  | { status: "refused"; conflict: CategoryConflict }
  /** The category is no longer listed. */
  | { status: "category-not-found" }
  /** Its answer was lost and nothing settled it: the category may have been saved. */
  | { status: "unconfirmed" }

/**
 * A category's name as it would be saved, and what is wrong with it among `categories`.
 * `own` is the category being changed, as read.
 */
export function checkCategoryName(
  typed: LocalisedText,
  categories: readonly Category[],
  own?: Category,
): { name: LocalisedText; problems: ListNameProblems } {
  return checkListName(typed, own?.name, (en) =>
    englishNameListed(en, categories, own?.id),
  )
}

/** Whether `edit` changes the category's name, in either language. */
export function changesCategory({ category, name }: CategoryEdit): boolean {
  return !sameName(category.name, name)
}

/** The conflict `edit` meets where the category's name is now `current`. */
export function categoryConflict(
  { category, name }: CategoryEdit,
  current: LocalisedText,
): CategoryConflict {
  return {
    pending: nameOver(current, { base: category.name, sent: name }),
    current,
  }
}
