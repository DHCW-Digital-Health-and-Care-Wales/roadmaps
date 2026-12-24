import { useMutation } from "@tanstack/react-query"

import type { Organisation } from "@/domain/roadmap/organisation"
import type {
  OrganisationEdit,
  OrganisationInput,
} from "@/domain/roadmap/organisation-changes"

import {
  useListsAdmin,
  useListWriteOptions,
  type ListWrite,
} from "./use-list-write"

/** Adding or changing one: items name theirs by id, so only the list is read. */
const ORGANISATION_WRITE: ListWrite = {
  kind: "organisation",
  reads: ["organisations"],
  marksSnapshots: true,
}

/** Retiring or reinstating one, which changes nothing a saved snapshot shows. */
const ORGANISATION_RETIREMENT: ListWrite = {
  ...ORGANISATION_WRITE,
  marksSnapshots: false,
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

/** Retires an organisation (STY-247 S1), which the items that are for it keep. */
export function useRetireOrganisation() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions(ORGANISATION_RETIREMENT),
    mutationFn: ({ id }: Organisation) => repository().retireOrganisation(id),
  })
}

/** Reinstates a retired organisation (STY-247 S2). */
export function useReinstateOrganisation() {
  const repository = useListsAdmin()
  return useMutation({
    ...useListWriteOptions(ORGANISATION_RETIREMENT),
    mutationFn: ({ id }: Organisation) =>
      repository().reinstateOrganisation(id),
  })
}
