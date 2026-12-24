import type { Organisation } from "@/domain/roadmap/organisation"
import {
  checkOrganisationInput,
  type OrganisationField,
  type OrganisationInput,
} from "@/domain/roadmap/organisation-changes"

import { useInputCheck } from "../shared-lists/use-input-check"

/** An organisation form's inputs, in the order they are filled in. */
const FIELDS: readonly OrganisationField[] = [
  "nameEn",
  "nameCy",
  "shortNameEn",
  "shortNameCy",
  "abbreviationEn",
  "abbreviationCy",
]

/**
 * An organisation form's input check, for `OrganisationForm`. `own` is the organisation
 * being changed, as `checkOrganisationInput` takes it. `refuseTaken` says that the API found
 * the text in `field` in use, and whether by a retired organisation, going by the
 * organisations `readAgain` since, if they were.
 */
export function useOrganisationInputCheck(
  organisations: readonly Organisation[],
  own?: Organisation,
) {
  const { refuse, ...inputCheck } = useInputCheck(
    FIELDS,
    (typed: OrganisationInput) =>
      checkOrganisationInput(typed, organisations, own),
  )
  const refuseTaken = (
    field: OrganisationField,
    input: OrganisationInput,
    readAgain: readonly Organisation[] | null,
  ) => {
    const { problems } = checkOrganisationInput(input, readAgain ?? [], own)
    refuse({ [field]: problems[field] ?? "taken" })
  }
  return { ...inputCheck, refuseTaken }
}
