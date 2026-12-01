import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"

/**
 * The repository a read or write calls, which the tab's scope may lack (API mode outside
 * any tenant, STY-117 D1). A read is disabled without one (`useEnabledWhileConnected`) and
 * no write is offered outside a tenant, so reaching here without one is a fault: it fails
 * that call, never the render.
 */
export function repositoryInScope(
  repository: RoadmapRepository | null,
): RoadmapRepository {
  if (repository === null) {
    throw new Error("No roadmap repository is in the tab's scope")
  }
  return repository
}
