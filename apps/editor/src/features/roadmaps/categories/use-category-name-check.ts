import type { Category } from "@/domain/roadmap/category"
import { checkCategoryName } from "@/domain/roadmap/category-changes"
import {
  CONTENT_LANGUAGES,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"

import { useInputCheck } from "../shared-lists/use-input-check"

/**
 * A category form's check, for `CategoryForm`. `own` is the category being changed, as
 * `checkCategoryName` takes it.
 */
export function useCategoryNameCheck(
  categories: readonly Category[],
  own?: Category,
) {
  return useInputCheck(CONTENT_LANGUAGES, (typed: LocalisedText) => {
    const { name, problems } = checkCategoryName(typed, categories, own)
    return { input: name, problems }
  })
}
