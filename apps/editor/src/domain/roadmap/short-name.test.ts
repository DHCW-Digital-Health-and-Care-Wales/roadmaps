import { describe, expect, it } from "vitest"

import vectorsJson from "../../../../../fixtures/short-names/vectors.json?raw"
import {
  checkShortName,
  SHORT_NAME_MAX_LENGTH,
  type ShortNameProblem,
  shortNameAddress,
  suggestShortName,
} from "./short-name"

/** A case of `fixtures/short-names/vectors.json`, which the API's tests also hold. */
interface ShortNameVector {
  case: string
  input: string
  shortName: string
  slug: string
  problem: ShortNameProblem | null
  /** Where the editor differs, counting UTF-16 units where the API counts code points. */
  editorProblem?: ShortNameProblem | null
}

// The file is the repository's own, typed by hand here as the API's test reads it.
const VECTORS = JSON.parse(vectorsJson) as readonly ShortNameVector[]

// `checkShortName` and `shortNameAddress` hold every case of the rule (STY-040 S1) in the
// vectors the API's tests also read: each problem, its order, trimming, joining and the slug.
describe("the short-name vectors the API shares (STY-128 S4)", () => {
  it.each(VECTORS)("$case", (vector) => {
    const problem =
      vector.editorProblem === undefined ? vector.problem : vector.editorProblem
    const checked = checkShortName(vector.input)

    expect(checked).toEqual(
      problem === null
        ? { shortName: vector.shortName }
        : { shortName: vector.shortName, problem },
    )
    expect(shortNameAddress(checked.shortName)).toBe(vector.slug)
  })
})

describe("suggestShortName (STY-041 S3)", () => {
  it("drops a final “roadmap” from the title, in any letter case", () => {
    expect(suggestShortName("Community Nursing roadmap")).toBe(
      "Community Nursing",
    )
    expect(suggestShortName("  Outpatient Booking  Roadmap ")).toBe(
      "Outpatient Booking",
    )
  })

  it("keeps a “roadmap” that is not the last word, or is the only one", () => {
    expect(suggestShortName("Roadmap for nursing")).toBe("Roadmap for nursing")
    expect(suggestShortName("Roadmap")).toBe("Roadmap")
    expect(suggestShortName("Nursingroadmap")).toBe("Nursingroadmap")
  })

  it("drops every character a short name can't hold, and the spaces left over", () => {
    expect(suggestShortName("Community Nursing (Pilot) / 2027 roadmap")).toBe(
      "Community Nursing Pilot 2027",
    )
    expect(suggestShortName("Ynys Môn: tests & scans")).toBe(
      "Ynys Môn tests scans",
    )
    expect(suggestShortName("Follow-up care")).toBe("Follow-up care")
  })

  it("suggests nothing for a title with nothing a short name can hold", () => {
    expect(suggestShortName("")).toBe("")
    expect(suggestShortName(" (…) ")).toBe("")
  })

  it("suggests no more than a short name can hold", () => {
    const suggested = suggestShortName(`${"Nursing ".repeat(20)}roadmap`)

    expect(suggested).toBe(`${"Nursing ".repeat(12)}Nurs`)
    expect(suggested).toHaveLength(SHORT_NAME_MAX_LENGTH)
    expect(checkShortName(suggested)).toEqual({ shortName: suggested })
  })

  it.each([
    "Community Nursing roadmap",
    "Môn (typed with a mark of its own: Môn)",
    "A/B testing — 2027!",
    `${"😀".repeat(60)} emoji`,
    // Cut where a letter of two UTF-16 units would be split.
    `a${"𝒜".repeat(80)}`,
  ])("suggests a name the rule allows, or none, for %j", (title) => {
    const suggested = suggestShortName(title)

    expect(checkShortName(suggested).shortName).toBe(suggested)
    expect(["blank", "no-address", undefined]).toContain(
      checkShortName(suggested).problem,
    )
  })
})
