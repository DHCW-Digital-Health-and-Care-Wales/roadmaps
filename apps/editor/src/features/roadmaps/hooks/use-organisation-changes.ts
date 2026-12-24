import { useMutation } from "@tanstack/react-query"

import type {
  OrganisationEdit,
  OrganisationInput,
} from "@/domain/roadmap/organisation-changes"

import {
  useListsAdmin,
  useListWriteOptions,
  type ListWrite,
} from "./use-list-write"

/** An organisation write's, either way: items name theirs by id, so only the list is read. */
const ORGANISATION_WRITE: ListWrite = {
  kind: "organisation",
  reads: ["organisations"],
  marksSnapshots: true,
}

/** Adds an organisation (STY-246 S1), which no item is for yet. */
export function useAddOrganisation() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions(ORGANISATION_WRITE),
    mutationFn: (input: OrganisationInput) =>
      repository().addOrganisation(input),
  })
}

/** Changes an organisation, on every item that is for it (STY-275 S2). */
export function useChangeOrganisation() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions(ORGANISATION_WRITE),
    mutationFn: (edit: OrganisationEdit) =>
      repository().changeOrganisation(edit),
  })
}
