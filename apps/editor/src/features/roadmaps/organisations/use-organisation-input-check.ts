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

/** An organisation form's input check, for `OrganisationForm`. */
export function useOrganisationInputCheck(
  organisations: readonly Organisation[],
) {
  return useInputCheck(FIELDS, (typed: OrganisationInput) =>
    checkOrganisationInput(typed, organisations),
  )
}
