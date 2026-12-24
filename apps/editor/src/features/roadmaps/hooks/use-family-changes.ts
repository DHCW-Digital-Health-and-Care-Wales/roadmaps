import { useMutation } from "@tanstack/react-query"

import type { FamilyEdit, FamilyInput } from "@/domain/roadmap/family-changes"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useListWriteOptions, type ListWrite } from "./use-list-write"

const FAMILY_WRITE = {
  kind: "family",
  reads: ["families", "roadmaps"],
} as const satisfies Partial<ListWrite>

/** Adds a family (STY-029 S2). */
export function useAddFamily() {
  const repository = useRoadmapRepository()
  return useMutation({
    ...useListWriteOptions({ ...FAMILY_WRITE, marksSnapshots: false }),
    mutationFn: (input: FamilyInput) =>
      repositoryInScope(repository).addFamily(input),
  })
}

/** Renames or recolours a family and its roadmaps (STY-029 S4). */
export function useChangeFamily() {
  const repository = useRoadmapRepository()
  return useMutation({
    ...useListWriteOptions({ ...FAMILY_WRITE, marksSnapshots: true }),
    mutationFn: (edit: FamilyEdit) =>
      repositoryInScope(repository).changeFamily(edit),
  })
}
