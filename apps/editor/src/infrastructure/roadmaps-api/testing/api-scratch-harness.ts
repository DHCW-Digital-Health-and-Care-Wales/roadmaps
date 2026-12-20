import { vi } from "vitest"

import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { ScratchTag } from "@/domain/roadmap/roadmap-scratch-repository"

import { createApiHttpClient } from "../api-http-client"
import { ApiRoadmapRepository } from "../api-roadmap-repository"
import { ApiRoadmapScratchRepository } from "../api-roadmap-scratch-repository"
import { createRoadmapItemsRevisionStore } from "../roadmap-items-revisions"
import { createTestRoadmapResponse } from "./roadmap-response"
import {
  BOOKING_EDIT,
  CARERS,
  NEW_ITEM_ID,
  VIDEO_CALLS,
  WEARABLES_DORMANT_EDIT,
  WEARABLES_REMOVAL,
} from "./scratch-fixtures"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"

export const ROADMAP_RESPONSE = createTestRoadmapResponse()
export const ROADMAP_UUID = ROADMAP_RESPONSE.id
export const ROADMAP = { itemsLocation: ROADMAP_UUID }
export const ROADMAP_PATH = `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_UUID}`
export const SCRATCH_PATH = `${ROADMAP_PATH}/scratch`
export const TAGS_PATH = "/api/v1/tenants/dhcw/tags"

export const RESOLVED_CARERS: ScratchTag = {
  id: CARERS,
  en: "Carers",
  cy: "Gofalwyr",
}

export const SAMPLE_CHANGES: RoadmapChanges = {
  roadmap: { title: { base: "NHS Wales App", value: "NHS App" } },
  items: [BOOKING_EDIT, WEARABLES_DORMANT_EDIT],
  newItems: [
    {
      ...VIDEO_CALLS,
      values: { ...VIDEO_CALLS.values, tags: "Carers, Wheelchair users" },
    },
  ],
  orders: [
    {
      placement: "next",
      base: [],
      items: [{ id: NEW_ITEM_ID }],
    },
  ],
  removals: [WEARABLES_REMOVAL],
}

/** Creates paired tenant-scoped roadmap and scratch repositories backed by one revision store. */
export function makeScratchRepositories(tenantSlug = "dhcw") {
  const httpClient = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  const itemsRevisions = createRoadmapItemsRevisionStore()
  const roadmaps = new ApiRoadmapRepository({
    http: httpClient,
    tenantSlug,
    itemsRevisions,
  })
  const scratch = new ApiRoadmapScratchRepository({
    http: httpClient,
    tenantSlug,
    itemsRevisions,
  })
  return { scratch, roadmaps }
}
