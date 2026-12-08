import { useStrings } from "../i18n"
import type { Category } from "../lib/content"
import { ContentText } from "./content-text"

/** A landing page group's name: its category's, or "Other roadmaps". */
export function CategoryName({ category }: { category: Category }) {
  const strings = useStrings()
  return category.name ? (
    <ContentText value={category.name} />
  ) : (
    strings.otherCategory.label
  )
}
