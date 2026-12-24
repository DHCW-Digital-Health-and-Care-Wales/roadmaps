import { useMutation } from "@tanstack/react-query"

import type { Category } from "@/domain/roadmap/category"
import type { CategoryEdit } from "@/domain/roadmap/category-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"

import {
  useListsAdmin,
  useListWriteOptions,
  type ListWrite,
} from "./use-list-write"

/** A write that changes nothing a roadmap or a snapshot shows, so only the list is read. */
const LIST_ALONE: ListWrite = {
  kind: "category",
  reads: ["categories"],
  marksSnapshots: false,
}

/** Adds a category (STY-245 S1), which no roadmap uses yet. */
export function useAddCategory() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions(LIST_ALONE),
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

/** Retires a category (STY-247 S1), which the roadmaps that have it keep. */
export function useRetireCategory() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions(LIST_ALONE),
    mutationFn: ({ id }: Category) => repository().retireCategory(id),
  })
}

/** Reinstates a retired category (STY-247 S2). */
export function useReinstateCategory() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions(LIST_ALONE),
    mutationFn: ({ id }: Category) => repository().reinstateCategory(id),
  })
}
