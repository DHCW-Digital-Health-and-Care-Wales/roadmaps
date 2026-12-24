import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import type { Category } from "@/domain/roadmap/category"
import { localise } from "@/domain/roadmap/localised-text"
import { useLanguage } from "@/i18n"

import { ContentText } from "../components/content-text"
import { OtherEntryName } from "../shared-lists/entry-name"
import { sortCategories } from "../sort-categories"

export interface CategoriesTableProps {
  labelledBy: string
  categories: readonly Category[]
  /** Each category's Change button; `null` where none may be changed. */
  change: {
    /** The button's id, so focus can return to it. */
    idOf: (category: Category) => string
    /** While another category write is under way. */
    disabled: boolean
    onChange: (category: Category) => void
  } | null
}

const headerCellClasses = "border-b px-4 py-3 text-start font-bold"
const cellClasses = "border-b px-4 py-3 align-top"

/**
 * The categories by name (`sortCategories`), each in the interface's language with the
 * other under it (STY-248 D12), and an Actions column only where they may be changed.
 */
export function CategoriesTable({
  labelledBy,
  categories,
  change,
}: CategoriesTableProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <table
      aria-labelledby={labelledBy}
      className="w-full border-collapse border bg-card text-card-foreground"
    >
      <thead>
        <tr>
          <th scope="col" className={headerCellClasses}>
            {t("roadmaps.families.categories.columns.category")}
          </th>
          {change && (
            <th scope="col" className={headerCellClasses}>
              {t("roadmaps.families.categories.columns.actions")}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {sortCategories(categories, language).map((category) => (
          <tr key={category.id}>
            <th scope="row" className={`${cellClasses} text-start font-normal`}>
              <p className="font-bold wrap-anywhere">
                <ContentText value={category.name} />
              </p>
              <OtherEntryName name={category.name} />
            </th>
            {change && (
              <td className={cellClasses}>
                <Button
                  id={change.idOf(category)}
                  variant="secondary"
                  size="sm"
                  disabled={change.disabled}
                  onClick={() => {
                    change.onChange(category)
                  }}
                >
                  {t("roadmaps.sharedLists.change")}{" "}
                  <span className="sr-only">
                    {localise(category.name, language)}
                  </span>
                </Button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
