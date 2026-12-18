import type {
  PutRoadmapScratchRequest,
  RoadmapScratchPayloadResponse,
  RoadmapTagResponse,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"

interface CreateTestStoredScratchOptions {
  /** Tenant tags (active and retired) available to resolve referenced IDs from. */
  readonly tenantTags?: readonly RoadmapTagResponse[]
  readonly version?: string
  readonly updatedAt?: string
}

const DEFAULT_VERSION = "0190f1c2-0000-7000-8000-0000000000b1"
const DEFAULT_UPDATED_AT = "2026-12-18T09:30:00Z"

/**
 * Builds the `StoredRoadmapScratchResponse` that `GET …/scratch` returns after storing
 * `request` (test code only): normalises every optional response key to `null`/`[]` and
 * resolves active/retired tenant tags referenced by the payload, excluding `newTags` IDs.
 */
export function createTestStoredScratchResponse(
  request: PutRoadmapScratchRequest,
  {
    tenantTags = [],
    version = DEFAULT_VERSION,
    updatedAt = DEFAULT_UPDATED_AT,
  }: CreateTestStoredScratchOptions = {},
): StoredRoadmapScratchResponse {
  const r = request.roadmap ?? {}
  const payload: RoadmapScratchPayloadResponse = {
    roadmap: {
      title: r.title ?? null,
      statusLabel: r.statusLabel ?? null,
      productLead: r.productLead ?? null,
      vision: r.vision ?? null,
      serviceDescription: r.serviceDescription ?? null,
      familyId: r.familyId ?? null,
      categoryId: r.categoryId ?? null,
      lastUpdated: r.lastUpdated
        ? {
            base: r.lastUpdated.base,
            value: r.lastUpdated.value,
            overwrite: r.lastUpdated.overwrite ?? false,
          }
        : null,
    },
    items: (request.items ?? []).map(({ itemId, fields }) => ({
      itemId,
      fields: {
        title: fields.title ?? null,
        description: fields.description ?? null,
        expectedOutcome: fields.expectedOutcome ?? null,
        phase: fields.phase ?? null,
        placement: fields.placement ?? null,
        details: fields.details ?? null,
        tagIds: fields.tagIds ?? null,
        organisationIds: fields.organisationIds ?? null,
      },
    })),
    newItems: (request.newItems ?? []).map((item) => ({
      id: item.id,
      title: item.title,
      placement: item.placement,
      description: item.description ?? null,
      expectedOutcome: item.expectedOutcome ?? null,
      phase: item.phase ?? null,
      details: item.details ?? null,
      tagIds: item.tagIds ?? [],
      organisationIds: item.organisationIds ?? [],
    })),
    orders: request.orders ?? [],
    removals: (request.removals ?? []).map(({ itemId, baseline }) => ({
      itemId,
      baseline: {
        placement: baseline.placement,
        title: { en: baseline.title.en, cy: baseline.title.cy ?? null },
        description: baseline.description
          ? {
              en: baseline.description.en,
              cy: baseline.description.cy ?? null,
            }
          : null,
        expectedOutcome: baseline.expectedOutcome
          ? {
              en: baseline.expectedOutcome.en,
              cy: baseline.expectedOutcome.cy ?? null,
            }
          : null,
        phase: baseline.phase
          ? { en: baseline.phase.en, cy: baseline.phase.cy ?? null }
          : null,
        details: baseline.details
          ? { en: baseline.details.en, cy: baseline.details.cy ?? null }
          : null,
        tagIds: baseline.tagIds ?? [],
        organisationIds: baseline.organisationIds ?? [],
      },
    })),
    newTags: (request.newTags ?? []).map(({ id, name }) => ({
      id,
      name: { en: name.en, cy: name.cy ?? null },
    })),
  }

  const pendingIds = new Set(payload.newTags.map(({ id }) => id))
  const referenced = new Set<string>()
  for (const item of payload.items) {
    for (const tagId of item.fields.tagIds?.base ?? []) referenced.add(tagId)
    for (const tagId of item.fields.tagIds?.value ?? []) referenced.add(tagId)
  }
  for (const item of payload.newItems) {
    for (const tagId of item.tagIds) referenced.add(tagId)
  }
  for (const removal of payload.removals) {
    for (const tagId of removal.baseline.tagIds) referenced.add(tagId)
  }
  for (const tagId of pendingIds) referenced.delete(tagId)

  return {
    version,
    baseRevision: request.baseRevision,
    updatedAt,
    payload,
    tags: tenantTags.filter(({ id }) => referenced.has(id)),
  }
}
