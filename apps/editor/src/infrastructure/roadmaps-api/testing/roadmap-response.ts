import type { RoadmapResponse } from "@roadmaps/api-types"

/**
 * A roadmap as `GET /api/v1/tenants/{tenantSlug}/roadmaps` lists it (test code only):
 * published, in a family and a category, with every optional part present, Welsh beside
 * English, editable and publishable by the caller, and holding no private scratch, unless
 * `overrides` says otherwise.
 */
export function createTestRoadmapResponse(
  overrides: Partial<RoadmapResponse> = {},
): RoadmapResponse {
  return {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000003",
    slug: "nhs-wales-app",
    shortName: "NHS Wales App",
    revision: 3,
    title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
    published: true,
    family: {
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000001",
      name: {
        en: "Digital Services for the Public",
        cy: "Gwasanaethau Digidol i'r Cyhoedd",
      },
      colour: "#7b2d8e",
    },
    category: {
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000002",
      name: { en: "Public Health & Apps", cy: null },
    },
    statusLabel: { en: "Live", cy: "Byw" },
    productLead: "Ffion Morgan",
    lastUpdated: "2024-12-02",
    vision: { en: "Everyone can manage their health.", cy: null },
    serviceDescription: { en: "The national app.", cy: "Yr ap cenedlaethol." },
    canEdit: true,
    canPublish: true,
    hasScratch: false,
    ...overrides,
  }
}
