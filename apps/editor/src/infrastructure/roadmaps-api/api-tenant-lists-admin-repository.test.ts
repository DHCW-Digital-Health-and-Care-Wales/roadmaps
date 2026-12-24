import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiTenantListsAdminRepository } from "./api-tenant-lists-admin-repository"
import { answerGet, PERSON_ID } from "./testing/api-roadmap-harness"

const ENTRY_ID = "5b0f1c2a-1d2e-4f30-8a41-000000000011"
const USAGE = {
  draftRoadmapIds: ["5b0f1c2a-1d2e-4f30-8a41-000000000041"],
  publishedRoadmapIds: ["5b0f1c2a-1d2e-4f30-8a41-000000000042"],
}
const ITEMS = { draftItemCount: 5, publishedItemCount: 3 }

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiTenantListsAdminRepository({ http: client, tenantSlug })
}

describe.each([
  ["families", "getFamilyUsage", USAGE, USAGE],
  ["categories", "getCategoryUsage", USAGE, USAGE],
  [
    "organisations",
    "getOrganisationUsage",
    { ...USAGE, ...ITEMS },
    { ...USAGE, itemCounts: { drafts: 5, published: 3 } },
  ],
] as const)(
  "ApiTenantListsAdminRepository's usage of its %s (STY-274 S3, STY-245 S2, STY-275 S2)",
  (list, read, answered, usage) => {
    const path = `/api/v1/tenants/dhcw/${list}/${ENTRY_ID}/usage`

    it("gives the shared drafts and the published versions that use the entry", async () => {
      answerGet(path, () => HttpResponse.json(answered))

      await expect(repositoryFor()[read](ENTRY_ID)).resolves.toEqual(usage)
    })

    it("names its tenant and entry as one encoded path segment each", async () => {
      const requests = answerGet(
        `/api/v1/tenants/a%20b/${list}/c%2Fd/usage`,
        () => HttpResponse.json(answered),
      )

      await repositoryFor("a b")[read]("c/d")

      expect(requests).toHaveLength(1)
    })

    it("aborts its request with its signal", async () => {
      const abort = new AbortController()
      const seen: AbortSignal[] = []
      server.use(
        http.get(path, ({ request }) => {
          seen.push(request.signal)
          abort.abort()
          return new Promise<never>(() => undefined)
        }),
      )

      await expect(
        repositoryFor()[read](ENTRY_ID, { signal: abort.signal }),
      ).rejects.toMatchObject({ name: "AbortError" })
      expect(seen[0]?.aborted).toBe(true)
    })
  },
)
