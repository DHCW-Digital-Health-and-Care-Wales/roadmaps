import { renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"

import {
  RoadmapRepositoryProvider,
  useRoadmapRepository,
  type RoadmapRepositoryFor,
} from "./roadmap-repository-context"
import { RoadmapScopeContext } from "./roadmap-scope"
import { createInMemoryRoadmapRepository } from "./testing/in-memory-roadmap-repository"

function renderInScope(
  tenantSlug: string | null,
  repositoryFor: RoadmapRepositoryFor,
) {
  return renderHook(useRoadmapRepository, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <RoadmapRepositoryProvider repositoryFor={repositoryFor}>
        <RoadmapScopeContext value={tenantSlug}>{children}</RoadmapScopeContext>
      </RoadmapRepositoryProvider>
    ),
  })
}

describe("useRoadmapRepository (STY-117 S1)", () => {
  it("returns the repository for the tab's scope, the one its query keys name", () => {
    const repository = createInMemoryRoadmapRepository()
    const repositoryFor = vi.fn<RoadmapRepositoryFor>(() => repository)

    const { result } = renderInScope("dhcw", repositoryFor)

    expect(result.current).toBe(repository)
    expect(repositoryFor).toHaveBeenCalledWith("dhcw")
    expect(repositoryFor).not.toHaveBeenCalledWith(null)
  })

  it("follows the scope as it changes", () => {
    const repositories = new Map<string | null, RoadmapRepository>([
      ["dhcw", createInMemoryRoadmapRepository()],
      ["cwm-aur", createInMemoryRoadmapRepository()],
    ])
    let scope = "dhcw"
    const { result, rerender } = renderHook(useRoadmapRepository, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <RoadmapRepositoryProvider
          repositoryFor={(slug) => repositories.get(slug) ?? null}
        >
          <RoadmapScopeContext value={scope}>{children}</RoadmapScopeContext>
        </RoadmapRepositoryProvider>
      ),
    })
    expect(result.current).toBe(repositories.get("dhcw"))

    scope = "cwm-aur"
    rerender()

    expect(result.current).toBe(repositories.get("cwm-aur"))
  })

  it("is null, without throwing, when the scope has no repository", () => {
    const { result } = renderInScope(null, () => null)

    expect(result.current).toBeNull()
  })

  it("throws outside a RoadmapRepositoryProvider", () => {
    expect(() => renderHook(useRoadmapRepository)).toThrow(
      /within a RoadmapRepositoryProvider/,
    )
  })
})
