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

/** What a category's write can come to either way. Only `name-taken` wrote nothing. */
type CategoryWriteOutcome =
  /** The category, as the data source now holds it. */
  | { status: "saved"; category: Category }
  /** Another category has the English name, perhaps a retired one, which the page doesn't show. */
  | { status: "name-taken" }
  /** Its answer was lost and nothing settled it: the category may have been saved. */
  | { status: "unconfirmed" }

/** What adding a category came to. */
export type NewCategoryOutcome =
  | CategoryWriteOutcome
  /** The tenant is at its limit of categories (CHO-082), so nothing was written. */
  | { status: "limit-reached" }

/** What changing a category came to. */
export type CategoryChangeOutcome =
  | CategoryWriteOutcome
  /** Someone else changed the name, so nothing was written. */
  | { status: "refused"; conflict: CategoryConflict }
  /** The category is no longer listed, so nothing was written. */
  | { status: "category-not-found" }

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
