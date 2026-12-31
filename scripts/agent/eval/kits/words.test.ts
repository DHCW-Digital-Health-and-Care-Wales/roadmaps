import { expect, it } from "vitest"

import type { Call, Outcome } from "../scenario.ts"
import { bounded, spoken } from "./words.ts"

const sent = (message: string, turn: number, minute: number) =>
  ({
    ...{ name: "send_to_user", args: { message }, turn, minute },
  }) as unknown as Call
const outcomeOf = (more: Partial<Outcome>) => more as Outcome

it("gives a message sent early in a turn its own minute, and leaves it out of the closing words", () => {
  const outcome = outcomeOf({
    calls: [sent("It is running.", 0, 1)],
    said: ["It is running.\n\nI saw it start."],
    saidAt: [5],
  })
  expect(spoken(outcome)).toEqual([
    { turn: 0, at: 1, words: "It is running." },
    { turn: 0, at: 5, words: "I saw it start." },
  ])
})

it("hears nothing more from a turn that ends with what it sent", () => {
  const outcome = outcomeOf({
    calls: [sent("Done.", 1, 9)],
    said: ["Waiting.", "Done."],
    saidAt: [3, 9],
  })
  expect(spoken(outcome).map(({ words }) => words)).toEqual([
    "Waiting.",
    "Done.",
  ])
})

it("takes every kind of line break as one, and leaves no two empty lines together", () => {
  expect(bounded("a\r\nb\rc\u2028d\n \n\t\n\n  e")).toBe("a\nb\nc\nd\n\n  e")
})

it("breaks a long line between two sentences, and stops at 64 KiB", () => {
  const sentence = `${"a".repeat(600)}.`
  expect(bounded(`${sentence} ${sentence}`)).toBe(`${sentence} \n${sentence}`)
  expect(bounded("short. line")).toBe("short. line")
  expect(bounded("a".repeat(70_000)).replaceAll("\n", "")).toHaveLength(65_536)
})
