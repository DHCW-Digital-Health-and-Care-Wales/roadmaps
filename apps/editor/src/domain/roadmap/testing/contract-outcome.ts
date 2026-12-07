import { expect } from "vitest"

import type { PublishOutcome } from "../roadmap-changes"

/**
 * The outcome without `public`, which only a data source that knows it gives: the API
 * says whether the roadmap is published once it is, as every roadmap these tests publish
 * is (STY-148 D1).
 */
export function settled(outcome: PublishOutcome): PublishOutcome {
  if (outcome.status !== "published" || outcome.public === undefined) {
    return outcome
  }
  expect(outcome.public).toBe(true)
  return { status: outcome.status }
}
