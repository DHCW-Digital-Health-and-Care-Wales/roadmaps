import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiTenantListsAdminRepository } from "./api-tenant-lists-admin-repository"
import { answerGet, FAMILIES, PERSON_ID } from "./testing/api-roadmap-harness"
import { errorEnvelope } from "./testing/error-envelope"

const FAMILY_ID = FAMILIES[0]?.id ?? expect.fail("no family")
const USAGE_PATH = `/api/v1/tenants/dhcw/families/${FAMILY_ID}/usage`
const USAGE = {
  draftRoadmapIds: ["5b0f1c2a-1d2e-4f30-8a41-000000000041"],
  publishedRoadmapIds: ["5b0f1c2a-1d2e-4f30-8a41-000000000042"],
}

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiTenantListsAdminRepository({ http: client, tenantSlug })
}

describe("ApiTenantListsAdminRepository.getFamilyUsage (STY-274 S3)", () => {
  it("gives the ids of the shared drafts and the published versions that use the family", async () => {
    answerGet(USAGE_PATH, () => HttpResponse.json(USAGE))

    await expect(repositoryFor().getFamilyUsage(FAMILY_ID)).resolves.toEqual(
      USAGE,
    )
  })

  it("names its tenant and family as one encoded path segment each", async () => {
    const requests = answerGet(
      "/api/v1/tenants/a%20b/families/c%2Fd/usage",
      () => HttpResponse.json(USAGE),
    )

    await repositoryFor("a b").getFamilyUsage("c/d")

    expect(requests).toHaveLength(1)
  })

  it.each([
    [
      "forbidden",
      403,
      "once the role may not edit the lists",
      "auth.permission_denied",
    ],
    ["not-found", 404, "once the family is not listed", "request.not_found"],
  ] as const)("rejects with %s (%i) %s", async (kind, status, _when, code) => {
    answerGet(USAGE_PATH, () => errorEnvelope(status, code))

    await expect(
      repositoryFor().getFamilyUsage(FAMILY_ID),
    ).rejects.toMatchObject({ kind, status })
  })

  it("aborts its request with its signal", async () => {
    const abort = new AbortController()
    const seen: AbortSignal[] = []
    server.use(
      http.get(USAGE_PATH, ({ request }) => {
        seen.push(request.signal)
        abort.abort()
        return new Promise<never>(() => undefined)
      }),
    )

    await expect(
      repositoryFor().getFamilyUsage(FAMILY_ID, { signal: abort.signal }),
    ).rejects.toMatchObject({ name: "AbortError" })
    expect(seen[0]?.aborted).toBe(true)
  })
})
