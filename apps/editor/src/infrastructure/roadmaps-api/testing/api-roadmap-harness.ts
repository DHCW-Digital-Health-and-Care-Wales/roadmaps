import type {
  RoadmapFamilyResponse,
  RoadmapResponse,
} from "@roadmaps/api-types"
import { http } from "msw/http"
import { vi } from "vitest"

import type { NewRoadmapInput } from "@/domain/roadmap/new-roadmap"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "../api-http-client"
import { ApiRoadmapRepository } from "../api-roadmap-repository"
import type { RoadmapItemsRevisionStore } from "../roadmap-items-revisions"
import { errorEnvelope } from "./error-envelope"
import { createTestRoadmapResponse } from "./roadmap-response"

export const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"

export const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const FAMILIES: readonly RoadmapFamilyResponse[] = [
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000011",
    name: { en: "Single Record", cy: "Cofnod Sengl" },
    colour: "#12a3c9",
  },
  {
    id: "5b0f1c2a-1d2e-4f30-8a41-000000000012",
    name: { en: "Medicines & Diagnostics", cy: null },
    colour: "#006747",
  },
]

export interface Sent {
  readonly body: Record<string, unknown>
  readonly headers: Headers
}

export function repositoryFor(
  tenantSlug = "dhcw",
  itemsRevisions?: RoadmapItemsRevisionStore,
): ApiRoadmapRepository {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiRoadmapRepository({ http: client, tenantSlug, itemsRevisions })
}

/** Answers one of the tenant's GETs with `answer`, recording each request. */
export function answerGet(
  path: string,
  answer: () => Response | Promise<Response>,
): Request[] {
  const requests: Request[] = []
  server.use(
    http.get(path, ({ request }) => {
      requests.push(request)
      return answer()
    }),
  )
  return requests
}

/** Answers the tenant's roadmap list with `answer`, recording each request's path. */
export function answerRoadmaps(
  answer: () => Response | Promise<Response>,
  path = "/api/v1/tenants/dhcw/roadmaps",
): string[] {
  const paths: string[] = []
  server.use(
    http.get(path, ({ request }) => {
      paths.push(new URL(request.url).pathname)
      return answer()
    }),
  )
  return paths
}

/**
 * Answers the tenant's `POST /roadmaps` with `answer`, given what was sent, recording
 * each request's headers and JSON body.
 */
export function answerAddRoadmap(
  answer: (sent: Sent) => Response | Promise<Response>,
): Sent[] {
  const sent: Sent[] = []
  server.use(
    http.post("/api/v1/tenants/dhcw/roadmaps", async ({ request }) => {
      const each = {
        body: (await request.json()) as Record<string, unknown>,
        headers: request.headers,
      }
      sent.push(each)
      return answer(each)
    }),
  )
  return sent
}

export function newRoadmap(
  overrides: Partial<NewRoadmapInput> = {},
): NewRoadmapInput {
  return {
    title: "Community Nursing roadmap",
    shortName: "Community Nursing",
    familyId: FAMILIES[0]?.id ?? null,
    categoryId: null,
    productLead: "",
    ...overrides,
  }
}

/** The roadmap the API answers a create with: what was sent, not published. */
export function createdRoadmap(
  { body }: Sent,
  overrides: Partial<RoadmapResponse> = {},
): RoadmapResponse {
  return createTestRoadmapResponse({
    id: body.id as string,
    slug: "community-nursing",
    shortName: "Community Nursing",
    revision: 1,
    title: { en: "Community Nursing roadmap", cy: null },
    latestSnapshot: {
      id: "5b0f1c2a-1d2e-4f30-8a41-000000000090",
      revision: 1,
    },
    publication: null,
    family: FAMILIES[0] ?? null,
    category: null,
    statusLabel: null,
    productLead: null,
    lastUpdated: null,
    vision: null,
    serviceDescription: null,
    ...overrides,
  })
}

export function refusal(
  code: string,
  params: Record<string, unknown> = {},
): Response {
  return errorEnvelope(409, code, params)
}
