import type {
  RoadmapSnapshotDetailResponse,
  RoadmapSnapshotResponse,
  RoadmapSnapshotsResponse,
  SnapshotRoadmapItemResponse,
  SnapshotRoadmapResponse,
} from "@roadmaps/api-types"

export function createTestSnapshotRoadmapResponse(
  overrides: Partial<SnapshotRoadmapResponse> = {},
): SnapshotRoadmapResponse {
  return {
    slug: "nhs-wales-app",
    shortName: "NHS Wales App",
    title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
    statusLabel: { en: "Live", cy: "Byw" },
    productLead: "Citizen Services team",
    lastUpdated: "2026-11-18",
    vision: { en: "One digital front door for patients", cy: null },
    serviceDescription: { en: "Access NHS Wales services online", cy: null },
    family: {
      id: "019b0000-0000-7000-8000-000000000101",
      name: { en: "Citizen Services", cy: "Gwasanaethau Dinasyddion" },
      colour: "#7c2855",
    },
    category: {
      id: "019b0000-0000-7000-8000-000000000201",
      name: { en: "Public facing", cy: "Ar gyfer y cyhoedd" },
      retiredAt: null,
    },
    ...overrides,
  }
}

export function createTestSnapshotItemResponse(
  overrides: Partial<SnapshotRoadmapItemResponse> = {},
): SnapshotRoadmapItemResponse {
  return {
    id: "019b0000-0000-7000-8000-000000002001",
    title: {
      en: "Hospital appointment reminders",
      cy: "Nodiadau atgoffa apwyntiadau ysbyty",
    },
    placement: "now",
    position: 0,
    description: {
      en: "Send notifications before outpatient clinic appointments.",
      cy: null,
    },
    expectedOutcome: {
      en: "Fewer missed hospital appointments.",
      cy: null,
    },
    phase: { en: "Beta", cy: "Beta" },
    tags: [
      {
        id: "019b0000-0000-7000-8000-000000003001",
        name: { en: "Patients", cy: "Cleifion" },
      },
    ],
    organisations: [
      {
        id: "019b0000-0000-7000-8000-000000004001",
        abbreviation: null,
        shortName: { en: "All Wales", cy: "Cymru gyfan" },
        name: { en: "All Wales", cy: "Cymru Gyfan" },
        national: true,
        retiredAt: null,
      },
    ],
    details: null,
    ...overrides,
  }
}

export function createTestSnapshotDetailResponse(
  overrides: Partial<RoadmapSnapshotDetailResponse> = {},
): RoadmapSnapshotDetailResponse {
  return {
    id: "019b0000-0000-7000-8000-000000001001",
    revision: 3,
    kind: "save",
    createdAt: "2026-11-18T14:20:00Z",
    author: {
      kind: "person",
      displayName: "Rhys Pritchard",
    },
    note: "Added autumn prescription tracking items",
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
    roadmap: createTestSnapshotRoadmapResponse(),
    items: [createTestSnapshotItemResponse()],
    ...overrides,
  }
}

export function createTestSnapshotMetadataResponse(
  overrides: Partial<RoadmapSnapshotResponse> = {},
): RoadmapSnapshotResponse {
  return {
    id: "019b0000-0000-7000-8000-000000001001",
    revision: 3,
    kind: "save",
    createdAt: "2026-11-18T14:20:00Z",
    author: {
      kind: "person",
      displayName: "Rhys Pritchard",
    },
    note: "Added autumn prescription tracking items",
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
    ...overrides,
  }
}

export function createTestSnapshotsPageResponse(
  overrides: Partial<RoadmapSnapshotsResponse> = {},
): RoadmapSnapshotsResponse {
  return {
    snapshots: [createTestSnapshotMetadataResponse()],
    nextBeforeRevision: null,
    ...overrides,
  }
}
