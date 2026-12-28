import { describe, expect, it } from "vitest"

import { markedLines, markedWords } from "./marked-text"

/** Runs as one string: `[-removed-]`, `{+added+}` and the rest as it is. */
function shown(before: string, after: string): string {
  return markedWords(before, after)
    .map(({ mark, text }) => {
      if (mark === "removed") return `[-${text}-]`
      return mark === "added" ? `{+${text}+}` : text
    })
    .join("")
}

describe("markedWords (STY-285 S3)", () => {
  it.each([
    ["nothing changed", "Book a visit", "Book a visit", "Book a visit"],
    [
      "a word replaced",
      "Book a visit.",
      "Book a call.",
      "Book a [-visit-]{+call+}.",
    ],
    [
      "words added inside",
      "Book a visit",
      "Book a home visit",
      "Book a {+home +}visit",
    ],
    [
      "words removed at the end",
      "Book a visit today",
      "Book a visit",
      "Book a visit[- today-]",
    ],
    ["a text written", "", "Book a visit", "{+Book a visit+}"],
    ["a text cleared", "Book a visit", "", "[-Book a visit-]"],
    [
      "a phrase replaced as one run",
      "See the old booking page now",
      "See the new clinic list now",
      "See the [-old booking page-]{+new clinic list+} now",
    ],
    [
      "short words kept between changes",
      "Book and pay",
      "Cancel and refund",
      "[-Book-]{+Cancel+} and [-pay-]{+refund+}",
    ],
    [
      "words with an apostrophe or a decimal point, whole",
      "Mae’r fersiwn 3.5 yma",
      "Mae’n fersiwn 3.6 yma",
      "[-Mae’r-]{+Mae’n+} fersiwn [-3.5-]{+3.6+} yma",
    ],
    ["a line break alone", "One\nTwo", "One Two", "One[-\n-]{+ +}Two"],
  ])("marks %s", (_, before, after, expected) => {
    expect(shown(before, after)).toBe(expected)
  })
})

describe("markedLines (STY-285 S3)", () => {
  it("marks each line in its place, a line at another level as removed and added", () => {
    expect(
      markedLines(
        [
          { text: "Bookings", level: 0 },
          { text: "By phone", level: 1 },
          { text: "Reminders", level: 1 },
          { text: "Letters", level: 0 },
        ],
        [
          { text: "Bookings", level: 0 },
          { text: "Online", level: 1 },
          { text: "Reminders", level: 0 },
          { text: "Letters", level: 0 },
          { text: "Texts", level: 0 },
        ],
      ),
    ).toEqual([
      { mark: "same", text: "Bookings", level: 0 },
      { mark: "removed", text: "By phone", level: 1 },
      { mark: "removed", text: "Reminders", level: 1 },
      { mark: "added", text: "Online", level: 1 },
      { mark: "added", text: "Reminders", level: 0 },
      { mark: "same", text: "Letters", level: 0 },
      { mark: "added", text: "Texts", level: 0 },
    ])
  })
})
