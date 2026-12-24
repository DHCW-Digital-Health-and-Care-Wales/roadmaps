import {
  checkFamilyInput,
  type FamilyFormField,
  type FamilyInput,
} from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"

import { useInputCheck } from "../shared-lists/use-input-check"

/** A family form's controls, in the order they are filled in. */
const FIELDS: readonly FamilyFormField[] = ["nameEn", "nameCy", "colour"]

/**
 * A family form's input check (S6), for `FamilyForm`. `own` is the family being changed,
 * as `checkFamilyInput` takes it.
 */
export function useFamilyInputCheck(families: readonly Family[], own?: Family) {
  return useInputCheck(FIELDS, (values: FamilyInput) =>
    checkFamilyInput(values, families, own),
  )
}
