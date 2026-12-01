import { describe, expect, it } from "vitest"

import { repositoryInScope } from "./repository-in-scope"
import { createInMemoryRoadmapRepository } from "./testing/in-memory-roadmap-repository"

describe("repositoryInScope (STY-117 D1)", () => {
  it("passes on the scope's repository", () => {
    const repository = createInMemoryRoadmapRepository()

    expect(repositoryInScope(repository)).toBe(repository)
  })

  it("fails a call made where the scope has none", () => {
    expect(() => repositoryInScope(null)).toThrow(/No roadmap repository/)
  })
})
