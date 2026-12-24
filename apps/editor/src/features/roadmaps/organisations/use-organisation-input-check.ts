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
 * being changed, as `checkOrganisationInput` takes it.
 */
export function useOrganisationInputCheck(
  organisations: readonly Organisation[],
  own?: Organisation,
) {
  return useInputCheck(FIELDS, (typed: OrganisationInput) =>
    checkOrganisationInput(typed, organisations, own),
  )
}
