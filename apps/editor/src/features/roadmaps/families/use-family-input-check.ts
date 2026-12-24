import { useState } from "react"

import {
  checkFamilyInput,
  type FamilyFormField,
  type FamilyInput,
  type FamilyInputProblems,
} from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"

/** A family form's controls, in the order they are filled in. */
const FIELDS: readonly FamilyFormField[] = ["nameEn", "nameCy", "colour"]

/**
 * A family form's input check (S6): the problems the last attempt found, and a request
 * to focus the first field with one, for `FamilyForm`. `own` is the family being changed,
 * as `checkFamilyInput` takes it.
 */
export function useFamilyInputCheck(families: readonly Family[], own?: Family) {
  const [problems, setProblems] = useState<FamilyInputProblems>({})
  const [focusRequest, setFocusRequest] = useState<{
    field: FamilyFormField
  } | null>(null)

  const refuse = (found: FamilyInputProblems) => {
    setProblems(found)
    const field = FIELDS.find((each) => found[each] !== undefined)
    setFocusRequest(field ? { field } : null)
  }

  /** The input checked and trimmed, or `null` once its problems are shown. */
  const check = (values: FamilyInput): FamilyInput | null => {
    const { input, problems: found } = checkFamilyInput(values, families, own)
    if (Object.keys(found).length > 0) {
      refuse(found)
      return null
    }
    setProblems({})
    setFocusRequest(null)
    return input
  }

  return { problems, focusRequest, check, refuse }
}
