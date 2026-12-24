import { useMutation } from "@tanstack/react-query"

import type { CategoryEdit } from "@/domain/roadmap/category-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { TenantListsAdminRepository } from "@/domain/roadmap/tenant-lists-admin-repository"

import { useListsAdminRepository } from "../lists-admin-repository-context"
import { useRoadmapScope } from "../roadmap-scope"
import { useListWriteOptions } from "./use-list-write"

/** The tenant's lists admin repository; no category is written without one. */
function useCategoryRepository(): () => TenantListsAdminRepository {
  const admin = useListsAdminRepository(useRoadmapScope())
  return () => {
    if (admin === null) {
      throw new Error("No lists admin repository is in the tab's scope")
    }
    return admin
  }
}

/** Adds a category (STY-245 S1), which no roadmap uses yet. */
export function useAddCategory() {
  const repository = useCategoryRepository()
  return useMutation({
    ...useListWriteOptions({
      kind: "category",
      reads: ["categories"],
      changesEntry: false,
    }),
    mutationFn: (name: LocalisedText) => repository().addCategory(name),
  })
}

/** Renames a category, on every roadmap that uses it (STY-245 S2). */
export function useChangeCategory() {
  const repository = useCategoryRepository()
  return useMutation({
    ...useListWriteOptions({
      kind: "category",
      reads: ["categories", "roadmaps"],
      changesEntry: true,
    }),
    mutationFn: (edit: CategoryEdit) => repository().changeCategory(edit),
  })
}
