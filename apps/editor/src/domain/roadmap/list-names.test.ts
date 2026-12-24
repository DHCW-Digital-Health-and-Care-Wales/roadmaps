import { describe, expect, it } from "vitest"

import { collapseWhiteSpace } from "@/lib/text"

import vectorsJson from "../../../../../fixtures/list-names/vectors.json?raw"
import { tagNameProblem } from "./field-length"
import { tagsOf } from "./roadmap-changes"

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
  // Run on a tag's name alone, which is held to every part of the rule: a shared list's
  // name shares it (`list-entry-name.test.ts`), and its form's input caps its length.
  it.each(VECTORS)("$case", ({ input, kept, problem }) => {
    const tags = tagsOf(input)

    // The Tags field drops a blank tag rather than refusing it.
    expect(tags.map(collapseWhiteSpace)).toEqual(
      problem === "blank" ? [] : [kept],
    )
    expect(tags.map(tagNameProblem)).toEqual(
      problem === "blank" ? [] : [problem],
    )
  })
})
