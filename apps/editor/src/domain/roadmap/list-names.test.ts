import { describe, expect, it } from "vitest"

import vectorsJson from "../../../../../fixtures/list-names/vectors.json?raw"
import { checkFamilyInput } from "./family-changes"
import { tagNameProblem } from "./field-length"
import { collapseTagName, tagsOf } from "./roadmap-changes"

/** A case of `fixtures/list-names/vectors.json`, which the API's tests also hold. */
interface ListNameVector {
  case: string
  input: string
  /** The name once its white space is collapsed. */
  kept: string
  problem: "blank" | "too-long" | "invisible-character" | null
}

// The file is the repository's own, typed by hand here as the API's test reads it.
const VECTORS = JSON.parse(vectorsJson) as readonly ListNameVector[]

describe("the list-name vectors the API shares (CHO-080 S2)", () => {
  // The family form's input caps a name's length, so the domain checks none.
  it.each(VECTORS.filter(({ problem }) => problem !== "too-long"))(
    "a family's name: $case",
    ({ input, kept, problem }) => {
      const checked = checkFamilyInput({ name: input, colour: "#00796b" }, [])

      expect(checked.input.name).toBe(kept)
      expect(checked.problems).toEqual(
        problem === null ? {} : { name: problem },
      )
    },
  )

  it.each(VECTORS)("a tag's name: $case", ({ input, kept, problem }) => {
    const tags = tagsOf(input)

    // The Tags field drops a blank tag rather than refusing it.
    expect(tags.map(collapseTagName)).toEqual(problem === "blank" ? [] : [kept])
    expect(tags.map(tagNameProblem)).toEqual(
      problem === "blank" ? [] : [problem],
    )
  })
})
