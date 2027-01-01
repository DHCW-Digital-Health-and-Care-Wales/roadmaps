import { describe, expect, it } from "vitest"

import { excerptOf } from "./excerpt"

/** The excerpt of `text` around each of `words`, each found part in brackets. */
function excerpt(text: string, ...words: string[]): string {
  const shown = excerptOf(
    text,
    words.map((word) => {
      const start = text.indexOf(word)
      return { start, end: start + word.length }
    }),
  )
  return shown.parts.reduceRight(
    (rest, { start, end }) =>
      `${rest.slice(0, start)}[${rest.slice(start, end)}]${rest.slice(end)}`,
    shown.text,
  )
}

const before = "Patients wait while their records move between hospitals. "
const after =
  " are then sent by post to each patient, who rings to change them, and rings again when the change is lost."

describe("excerptOf (STY-320 S3)", () => {
  it("shows a short text whole, every part marked", () => {
    expect(excerpt("Letters sent by post", "Letters", "post")).toBe(
      "[Letters] sent by [post]",
    )
  })

  it("cuts a long text between words on both sides of the match", () => {
    expect(excerpt(`${before}Letters${after}`, "Letters")).toBe(
      "…their records move between hospitals. [Letters] are then sent by post to each patient, who rings to change them, and…",
    )
  })

  it("starts at the beginning, and ends at the end, where the match is near one", () => {
    expect(excerpt(`Letters${after}${after}`, "Letters")).toMatch(
      /^\[Letters\] are .*…$/u,
    )
    expect(excerpt(`${before}${before}Letters`, "Letters")).toMatch(
      /^….* \[Letters\]$/u,
    )
  })

  it("goes on to another word found further on, with the gap between them shown", () => {
    expect(excerpt(`${before}Letters${after}${after}`, "Letters", "lost")).toBe(
      "…their records move between hospitals. [Letters] are then sent by post to each patient, who rings to change them, and rings again when the change is [lost]. are then sent by post to each patient, who rings to change them, and rings…",
    )
    expect(
      excerpt(
        `${before}Letters${after}${before}${before}Nurses`,
        "Letters",
        "Nurses",
      ),
    ).toMatch(/^….*\[Letters\].*and….*\[Nurses\]$/u)
  })

  it("leaves out more of a word it already shows", () => {
    const text = `Letters${after}${after}letters`
    const shown = excerptOf(text, [
      { start: 0, end: 7 },
      { start: text.length - 7, end: text.length },
    ])
    expect(shown.parts).toEqual([{ start: 0, end: 7 }])
  })

  it("keeps a match longer than an excerpt whole, with no spaces to cut at", () => {
    const word = "x".repeat(200)
    expect(excerpt(word, word)).toBe(`[${word}]`)
    const cut = excerpt(
      `${"a".repeat(300)}letters${"b".repeat(300)}`,
      "letters",
    )
    expect(cut).toContain("[letters]")
    expect(cut.length).toBeLessThan(140)
  })
})
