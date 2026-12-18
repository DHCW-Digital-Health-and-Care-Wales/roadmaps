import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiRoadmapRepository } from "./api-roadmap-repository"
import { createTestRoadmapResponse } from "./testing/roadmap-response"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const response = createTestRoadmapResponse()

function repositoryFor(): RoadmapRepository {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiRoadmapRepository({ http: client, tenantSlug: "dhcw" })
}

describe("ApiRoadmapRepository retired parity shim (STY-186 D18)", () => {
  it("fails closed on publishRoadmapChanges with zero HTTP requests", async () => {
    const requests: string[] = []
    server.use(
      http.all("/api/v1/*", ({ request }) => {
        requests.push(`${request.method} ${new URL(request.url).pathname}`)
        return HttpResponse.json({})
      }),
    )

    const repository = repositoryFor()
    await expect(
      repository.publishRoadmapChanges("nhs-wales-app", NO_CHANGES),
    ).rejects.toMatchObject({ kind: "unknown", retryable: false })
    expect(requests).toEqual([])
  })

  it("fails closed on setRoadmapPublished with changes and sends zero HTTP requests", async () => {
    const requests: string[] = []
    server.use(
      http.all("/api/v1/*", ({ request }) => {
        requests.push(`${request.method} ${new URL(request.url).pathname}`)
        return HttpResponse.json({})
      }),
    )

    const loaded = {
      ...createTestRoadmap("nhs-wales-app", "NHS Wales App"),
      itemsLocation: response.id,
      published: false,
    }
    const repository = repositoryFor()
    await expect(
      repository.setRoadmapPublished(loaded, {
        published: true,
        changes: NO_CHANGES,
      }),
    ).rejects.toBeInstanceOf(AppError)
    expect(requests).toEqual([])
  })
})
