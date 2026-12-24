import type { Category } from "@/domain/roadmap/category"
import type { TenantListsAdminRepository } from "@/domain/roadmap/tenant-lists-admin-repository"

import { categoryListQueryOptions } from "../hooks/roadmap-queries"
import {
  useReinstateCategory,
  useRetireCategory,
} from "../hooks/use-category-changes"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import { RetireDialog } from "../shared-lists/retire-dialog"
import {
  ReinstateDialog,
  type RetirementDialogState,
} from "../shared-lists/retirement-dialog"

/** Asks before a category is retired, naming what uses it (STY-247 S1). */
export function RetireCategoryDialog({
  category,
  admin,
  ...state
}: RetirementDialogState & {
  category: Category
  /** Reads what uses the category. */
  admin: TenantListsAdminRepository
}) {
  const listQuery = categoryListQueryOptions(
    useRoadmapRepository(),
    useRoadmapKeys(),
  )
  return (
    <RetireDialog
      {...state}
      list="categories"
      entry={category}
      write={useRetireCategory()}
      listQuery={listQuery}
      readUsage={(options) => admin.getCategoryUsage(category.id, options)}
    />
  )
}

/** Asks before a retired category is reinstated (STY-247 S2). */
export function ReinstateCategoryDialog({
  category,
  ...state
}: RetirementDialogState & { category: Category }) {
  return (
    <ReinstateDialog
      {...state}
      list="categories"
      entry={category}
      write={useReinstateCategory()}
    />
  )
}
