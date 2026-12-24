import type { Category } from "@/domain/roadmap/category"
import { type ContentLanguage, localise } from "@/domain/roadmap/localised-text"

import { textOrder } from "./title-order"

/**
 * The categories in the order every screen shows them: by the name shown in `language`,
 * as people read it (`textOrder`), then by ID. The repository gives them in the data
 * source's order, which the public site may show them in; `categories` is not changed.
 */
export function sortCategories(
  categories: readonly Category[],
  language: ContentLanguage,
): Category[] {
  const compare = textOrder(language)
  return categories.toSorted(
    (a, b) =>
      compare(localise(a.name, language), localise(b.name, language)) ||
      (a.id < b.id ? -1 : 1),
  )
}
