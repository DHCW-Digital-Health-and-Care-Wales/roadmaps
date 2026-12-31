import { join } from "node:path"

import { expect, it, vi } from "vitest"

import groups from "./judge/human.json" with { type: "json" }
import { panel } from "./judge.ts"
import { interview, worker } from "./language.ts"

/** The saved decisions are this version's, whichever is pinned now. A later one has yet to be compared with the owner. */
vi.mock(import("./config.ts"), async (original) => {
  const config = await original()
  const { models } = config
  return {
    ...config,
    models: { ...models, neon: { ...models.neon, version: "1.6.2" } },
  }
})

it("replays the blind Neon comparison against only the question the owner labelled", () => {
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
