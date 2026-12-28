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
    [
      "a comma moved past a word, and not the word",
      "Send letters today, if possible.",
      "Send letters, today if possible.",
      "Send letters{+,+} today[-,-] if possible.",
    ],
    [
      "a comma moved back past a word, and not the word",
      "Send letters, today if possible.",
      "Send letters today, if possible.",
      "Send letters[-,-] today{+,+} if possible.",
    ],
    [
      "words added after a text, and not the ones they repeat",
      "Book an appointment.",
      "Book an appointment. Need to change an appointment?",
      "Book an appointment.{+ Need to change an appointment?+}",
    ],
    [
      "words removed after a text, and not the ones they repeat",
      "Book an appointment. Need to change an appointment?",
      "Book an appointment.",
      "Book an appointment.[- Need to change an appointment?-]",
    ],
    [
      "words added before a text, and not its punctuation",
      "View, edit and share records.",
      "View and edit settings. View, edit and share records.",
      "View{+ and edit settings. View+}, edit and share records.",
    ],
    [
      "words removed before a text, and not its punctuation",
      "View and edit settings. View, edit and share records.",
      "View, edit and share records.",
      "View[- and edit settings. View-], edit and share records.",
    ],
  ])("marks %s", (_, before, after, expected) => {
    expect(shown(before, after)).toBe(expected)
  })

  it("marks a text of too many single letters to weigh up as rewritten whole", () => {
    const before = "a b ".repeat(1_000)
    const after = "b c ".repeat(1_000)
    expect(markedWords(before, after)).toEqual([
      { mark: "removed", text: before },
      { mark: "added", text: after },
    ])
  })
})

/** An outline from lines each nested by its leading hyphens. */
function outline(...lines: string[]) {
  return lines.map((line) => {
    const text = line.replace(/^-*/, "")
    return { text, level: line.length - text.length }
  })
}

describe("markedLines (STY-285 S3)", () => {
  it.each([
    {
      label:
        "each line in its place, one at another level as removed and added",
      before: outline("Bookings", "-By phone", "-Reminders", "Letters"),
      after: outline("Bookings", "-Online", "Reminders", "Letters", "Texts"),
      expected: [
        "same Bookings",
        "removed -By phone",
        "removed -Reminders",
        "added -Online",
        "added Reminders",
        "same Letters",
        "added Texts",
      ],
    },
    {
      label: "a line moved up to another heading, and neither heading",
      before: outline("Patients", "Staff", "-Online"),
      after: outline("Patients", "-Online", "Staff"),
      expected: [
        "same Patients",
        "added -Online",
        "same Staff",
        "removed -Online",
      ],
    },
    {
      label: "a line moved down to another heading, and neither heading",
      before: outline("Patients", "-Online", "Staff"),
      after: outline("Patients", "Staff", "-Online"),
      expected: [
        "same Patients",
        "removed -Online",
        "same Staff",
        "added -Online",
      ],
    },
    {
      label: "a heading renamed after a new one, and not the lines it keeps",
      before: outline("Bookings", "-Online", "-By phone"),
      after: outline("Letters", "Appointments", "-Online", "-By text"),
      expected: [
        "added Letters",
        "removed Bookings",
        "added Appointments",
        "same -Online",
        "removed -By phone",
        "added -By text",
      ],
    },
    {
      label: "a heading as renamed to the one that keeps the most of its lines",
      before: outline("Bookings", "-Online", "-By phone"),
      after: outline(
        "Reminders",
        "-Delivery",
        "--Online",
        "Letters",
        "-Online",
        "Appointments",
        "-Online",
        "-By phone",
      ),
      expected: [
        "added Reminders",
        "added -Delivery",
        "added --Online",
        "added Letters",
        "added -Online",
        "removed Bookings",
        "added Appointments",
        "same -Online",
        "same -By phone",
      ],
    },
  ])("marks $label", ({ before, after, expected }) => {
    expect(
      markedLines(before, after).map(
        ({ mark, text, level }) => `${mark} ${"-".repeat(level)}${text}`,
      ),
    ).toEqual(expected)
  })
})
