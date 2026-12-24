import { useState } from "react"

/**
 * An entry form's input check: the problems the last attempt found, and a request to
 * focus the first of `fields`, given in the order they are filled in, with one. `run`
 * gives the input as it would be saved, and what is wrong with it.
 */
export function useInputCheck<Input, Problems extends object>(
  fields: readonly (keyof Problems)[],
  run: (values: Input) => { input: Input; problems: Problems },
) {
  const [problems, setProblems] = useState<Partial<Problems>>({})
  const [focusRequest, setFocusRequest] = useState<{
    field: keyof Problems
  } | null>(null)

  const refuse = (found: Partial<Problems>) => {
    setProblems(found)
    const field = fields.find((each) => found[each] !== undefined)
    setFocusRequest(field ? { field } : null)
  }

  /** The input as it would be saved, or `null` once its problems are shown. */
  const check = (values: Input): Input | null => {
    const { input, problems: found } = run(values)
    refuse(found)
    return Object.keys(found).length > 0 ? null : input
  }

  return { problems, focusRequest, check, refuse }
}
