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
  ListEntryButtons,
  type ListEntryActions,
} from "../shared-lists/list-entry-buttons"
import { RetiredOn } from "../shared-lists/retired-on"
import { sortCategories } from "../sort-categories"

export interface CategoriesTableProps {
  labelledBy: string
  categories: readonly Category[]
  /** Each category's buttons; `null` where none may be changed. */
  actions: ListEntryActions<Category> | null
}

/**
 * The categories by name (`sortCategories`), each in the interface's language with the
 * other under it (STY-248 D12), and an Actions column only where they may be changed.
 */
export function CategoriesTable({
  labelledBy,
  categories,
  actions,
}: CategoriesTableProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <ListTable
      labelledBy={labelledBy}
      columns={[
        t("roadmaps.families.categories.columns.category"),
        ...(actions ? [t("roadmaps.sharedLists.actions")] : []),
      ]}
    >
      {sortCategories(categories, language).map((category) => (
        <tr key={category.id}>
          <ListRowHeader>
            <p className="font-bold wrap-anywhere">
              <ContentText value={category.name} />
            </p>
            <OtherEntryName name={category.name} />
            <RetiredOn retiredAt={category.retiredAt} />
          </ListRowHeader>
          {actions && (
            <ListCell>
              <ListEntryButtons entry={category} actions={actions} />
            </ListCell>
          )}
        </tr>
      ))}
    </ListTable>
  )
}
