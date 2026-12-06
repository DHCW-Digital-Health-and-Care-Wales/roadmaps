import type { RoadmapItemResponse } from "@roadmaps/api-types"

/**
 * An item as `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items` lists it (test
 * code only): Now, with an English title and nothing else unless `overrides` adds it.
 */
export function createTestRoadmapItemResponse(
  overrides: Partial<RoadmapItemResponse> = {},
): RoadmapItemResponse {
  return {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000101",
    placement: "now",
    position: 0,
    title: { en: "Book GP appointments", cy: null },
    description: null,
    expectedOutcome: null,
    phase: null,
    details: null,
    tags: [],
    organisationIds: [],
    ...overrides,
  }
}
