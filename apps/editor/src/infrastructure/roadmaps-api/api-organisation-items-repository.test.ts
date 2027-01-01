import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiOrganisationItemsRepository } from "./api-organisation-items-repository"
import { createTestRoadmapItemResponse } from "./testing/roadmap-item-response"

const LETTERS = "5b0f1c2a-1d2e-4f30-8a41-000000000011"
const EMPTY = "5b0f1c2a-1d2e-4f30-8a41-000000000012"

function repositoryFor(tenantSlug: string) {
  const client = createApiHttpClient({
    personId: () => "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40",
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiOrganisationItemsRepository({ http: client, tenantSlug })
}

// The shared seams' cases are held once on `createApiHttpClient`; these hold each
// method's own path and mapping.
describe("ApiOrganisationItemsRepository (STY-320)", () => {
  it("lists every roadmap's items by where they are kept, in the API's order, a roadmap with none included", async () => {
    server.use(
      http.get("/api/v1/tenants/dhcw/items", () =>
        HttpResponse.json({
          roadmaps: [
            {
              id: LETTERS,
              revision: 4,
              items: [
                createTestRoadmapItemResponse({
                  title: { en: "Letters", cy: "Llythyrau" },
                }),
              ],
            },
            { id: EMPTY, revision: 1, items: [] },
          ],
        }),
      ),
    )

    const items = await repositoryFor("dhcw").listAllItems()

    expect([...items.keys()]).toEqual([LETTERS, EMPTY])
    expect(items.get(LETTERS)).toMatchObject({
      revision: 4,
      items: [{ title: { en: "Letters", cy: "Llythyrau" }, placement: "now" }],
    })
    expect(items.get(EMPTY)).toEqual({ revision: 1, items: [] })
  })

  it("lists one roadmap's items through that roadmap's own read", async () => {
    server.use(
      http.get(`/api/v1/tenants/dhcw/roadmaps/${LETTERS}/items`, () =>
        HttpResponse.json({
          revision: 5,
          items: [createTestRoadmapItemResponse()],
        }),
      ),
    )

    await expect(
      repositoryFor("dhcw").listItemsOf(LETTERS),
    ).resolves.toMatchObject({
      revision: 5,
      items: [{ title: { en: "Book GP appointments" } }],
    })
  })
})
