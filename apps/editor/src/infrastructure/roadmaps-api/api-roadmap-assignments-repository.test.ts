import type { RoadmapAssignmentsResponse } from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiRoadmapAssignmentsRepository } from "./api-roadmap-assignments-repository"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const RHYS = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"
const APP = "c0ffee00-0000-4000-8000-000000000021"

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiRoadmapAssignmentsRepository({ http: client, tenantSlug })
}

/** Answers `path` with `answer`, recording each request's path as sent. */
function answer(
  body: RoadmapAssignmentsResponse,
  path = "/api/v1/tenants/dhcw/roadmap-assignments",
): string[] {
  const paths: string[] = []
  server.use(
    http.get(path, ({ request }) => {
      paths.push(new URL(request.url).pathname)
      return HttpResponse.json(body)
    }),
  )
  return paths
}

// The shared seams' cases (a refusal, a lost request, a cancelled call, the answer's
// schema, the path guard) are held once on `createApiHttpClient`; this holds the
// method's own mapping.
describe("ApiRoadmapAssignmentsRepository.listAssignments (STY-180 S1)", () => {
  it("names each roadmap by the API's id for it, in the API's order, with who may be assigned", async () => {
    answer({
      assignments: [
        { roadmapId: APP, personId: PERSON_ID, displayName: "Carys Evans" },
        { roadmapId: APP, personId: RHYS, displayName: "Rhys Pritchard" },
      ],
      assignableMembers: [
        { personId: PERSON_ID, displayName: "Carys Evans" },
        { personId: RHYS, displayName: "Rhys Pritchard" },
      ],
    })

    await expect(repositoryFor().listAssignments()).resolves.toEqual({
      assignments: [
        {
          roadmapLocation: APP,
          personId: PERSON_ID,
          displayName: "Carys Evans",
        },
        { roadmapLocation: APP, personId: RHYS, displayName: "Rhys Pritchard" },
      ],
      assignableMembers: [
        { personId: PERSON_ID, displayName: "Carys Evans" },
        { personId: RHYS, displayName: "Rhys Pritchard" },
      ],
    })
  })

  it("keeps who may be assigned unknown to a member the API doesn't tell", async () => {
    answer({ assignments: [], assignableMembers: null })

    await expect(repositoryFor().listAssignments()).resolves.toEqual({
      assignments: [],
      assignableMembers: null,
    })
  })

  it("reads its own tenant's, the slug one encoded segment", async () => {
    const paths = answer(
      { assignments: [], assignableMembers: [] },
      "/api/v1/tenants/:tenantSlug/roadmap-assignments",
    )

    await repositoryFor("cwm aur/x").listAssignments()

    expect(paths).toEqual(["/api/v1/tenants/cwm%20aur%2Fx/roadmap-assignments"])
  })
})
