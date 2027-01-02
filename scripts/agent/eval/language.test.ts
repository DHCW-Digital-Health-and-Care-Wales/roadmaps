import { join } from "node:path"

import { expect, it } from "vitest"

import groups from "./judge/human.json" with { type: "json" }
import { panel } from "./judge.ts"
import { interview, worker } from "./language.ts"

it("replays the blind Neon comparison against only the question the owner labelled", () => {
  // Saved for the pinned Antigravity version. After a move every answer is "unknown": see README.md, "Move the pins".
  const judge = panel("neon", join(import.meta.dirname, "judge/neon.json"))
  expect(groups.map((group) => group.claim).sort()).toEqual(
    Object.keys({ ...interview, ...worker }).sort(),
  )
  for (const { claim, context, examples } of groups) {
    const claims = claim === "engineering" ? interview : worker
    expect(new Set(examples.map((e) => e.message)).size).toBe(8)
    expect(examples.filter((e) => e.expected)).toHaveLength(4)
    for (const { message, expected } of examples) {
      expect(judge.read(message, claims, context)[claim], message).toBe(
        expected,
      )
    }
  }
})
