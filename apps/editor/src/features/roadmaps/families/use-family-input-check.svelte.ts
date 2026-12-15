import {
  checkFamilyInput,
  type FamilyField,
  type FamilyInput,
  type FamilyInputProblems,
} from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"

export interface FamilyFocusRequest {
  readonly field: FamilyField
}

/**
 * A family form's input check (S6): the problems the last attempt found, and a request
 * to focus the first field with one, for `FamilyForm`.
 */
export function useFamilyInputCheck(
  families: readonly Family[] | (() => readonly Family[]),
  ownId?: string | (() => string | undefined),
) {
  const getFamilies = typeof families === "function" ? families : () => families
  const getOwnId = typeof ownId === "function" ? ownId : () => ownId

  let problems = $state<FamilyInputProblems>({})
  let focusRequest = $state<FamilyFocusRequest | null>(null)

  const refuse = (found: FamilyInputProblems) => {
    problems = found
    focusRequest = { field: found.name ? "name" : "colour" }
  }

  /** The input checked and trimmed, or `null` once its problems are shown. */
  const check = (values: FamilyInput): FamilyInput | null => {
    const { input, problems: found } = checkFamilyInput(
      values,
      getFamilies(),
      getOwnId(),
    )
    if (found.name || found.colour) {
      refuse(found)
      return null
    }
    problems = {}
    return input
  }

  return {
    get problems() {
      return problems
    },
    get focusRequest() {
      return focusRequest
    },
    check,
    refuse,
    clearFocusRequest: () => {
      focusRequest = null
    },
  }
}
