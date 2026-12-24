import { useMutation } from "@tanstack/react-query"

import type { CategoryEdit } from "@/domain/roadmap/category-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"

import { useListsAdmin, useListWriteOptions } from "./use-list-write"

/** Adds a category (STY-245 S1), which no roadmap uses yet. */
export function useAddCategory() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions({
      kind: "category",
      reads: ["categories"],
      marksSnapshots: false,
    }),
    mutationFn: (name: LocalisedText) => repository().addCategory(name),
  })
}

/** Renames a category, on every roadmap that uses it (STY-245 S2). */
export function useChangeCategory() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions({
      kind: "category",
      reads: ["categories", "roadmaps"],
      marksSnapshots: true,
    }),
    mutationFn: (edit: CategoryEdit) => repository().changeCategory(edit),
  })
}
