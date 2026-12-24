import type { Category } from "@/domain/roadmap/category"
import { checkCategoryName } from "@/domain/roadmap/category-changes"
import {
  CONTENT_LANGUAGES,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"

import { useInputCheck } from "../shared-lists/use-input-check"

/**
 * A category form's check, for `CategoryForm`. `own` is the category being changed, as
 * `checkCategoryName` takes it. `refuseTaken` says that the API found `name` in use, and
 * whether by a retired category, going by the categories `readAgain` since, if they were.
 */
export function useCategoryNameCheck(
  categories: readonly Category[],
  own?: Category,
) {
  const { refuse, ...inputCheck } = useInputCheck(
    CONTENT_LANGUAGES,
    (typed: LocalisedText) => {
      const { name, problems } = checkCategoryName(typed, categories, own)
      return { input: name, problems }
    },
  )
  const refuseTaken = (
    name: LocalisedText,
    readAgain: readonly Category[] | null,
  ) => {
    const { problems } = checkCategoryName(name, readAgain ?? [], own)
    refuse({ en: problems.en ?? "taken" })
  }
  return { ...inputCheck, refuseTaken }
}
