import { useTranslation } from "react-i18next"

import {
  ListCell,
  ListRowHeader,
  ListTable,
} from "@/components/layout/list-table"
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
    <ListTable
      labelledBy={labelledBy}
      columns={[
        t("roadmaps.families.categories.columns.category"),
        ...(change ? [t("roadmaps.families.categories.columns.actions")] : []),
      ]}
    >
      {sortCategories(categories, language).map((category) => (
        <tr key={category.id}>
          <ListRowHeader>
            <p className="font-bold wrap-anywhere">
              <ContentText value={category.name} />
            </p>
            <OtherEntryName name={category.name} />
          </ListRowHeader>
          {change && (
            <ListCell>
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
            </ListCell>
          )}
        </tr>
      ))}
    </ListTable>
  )
}
