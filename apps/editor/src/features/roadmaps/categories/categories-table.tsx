import { useTranslation } from "react-i18next"

import {
  ListCell,
  ListRowHeader,
  ListTable,
} from "@/components/layout/list-table"
import type { Category } from "@/domain/roadmap/category"
import { useLanguage } from "@/i18n"

import { ContentText } from "../components/content-text"
import { OtherEntryName } from "../shared-lists/entry-name"
import {
  ListChangeButton,
  type ListChange,
} from "../shared-lists/list-change-button"
import { sortCategories } from "../sort-categories"

export interface CategoriesTableProps {
  labelledBy: string
  categories: readonly Category[]
  /** Each category's Change button; `null` where none may be changed. */
  change: ListChange<Category> | null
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
        ...(change ? [t("roadmaps.sharedLists.actions")] : []),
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
              <ListChangeButton entry={category} change={change} />
            </ListCell>
          )}
        </tr>
      ))}
    </ListTable>
  )
}
