import { useMutation } from "@tanstack/react-query"

import type { OrganisationInput } from "@/domain/roadmap/organisation-changes"

import { useListsAdmin, useListWriteOptions } from "./use-list-write"

/** Adds an organisation (STY-246 S1), which no item is for yet. */
export function useAddOrganisation() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions({
      kind: "organisation",
      reads: ["organisations"],
      marksSnapshots: true,
    }),
    mutationFn: (input: OrganisationInput) =>
      repository().addOrganisation(input),
  })
}
