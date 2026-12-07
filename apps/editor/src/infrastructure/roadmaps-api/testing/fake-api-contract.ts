import { HttpResponse } from "msw"
import { http } from "msw/http"
import { vi } from "vitest"

import type {
  LocalisedTextResponse,
  Permission,
  RoadmapItemResponse,
  RoadmapResponse,
} from "@roadmaps/api-types"

import { detailsValue } from "@/domain/roadmap/item-details"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { ContractDataSource } from "@/domain/roadmap/testing/contract-data-source"
import { categoriesOf, familiesOf } from "@/domain/roadmap/testing/linked-lists"
import type {
  ContractOptions,
  RoadmapItemsById,
  RoadmapRepositoryContractSetup,
} from "@/domain/roadmap/testing/roadmap-repository-contract"
import { inStep } from "@/domain/roadmap/testing/test-roadmap"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { server } from "@/test/msw-server"

import {
  type FakeAnswer,
  FakeRoadmapsApi,
  type FakeTag,
  item,
  refusal,
  UUID,
} from "../../../../tests/fixtures/roadmaps-api/fake-roadmaps-api"
import { PLACEMENTS } from "../../../../tests/fixtures/roadmaps-api/scratch-merge"
import { createApiHttpClient } from "../api-http-client"
import { ApiRoadmapRepository } from "../api-roadmap-repository"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"

const EVERY_PERMISSION: readonly Permission[] = [
  "roadmaps:create",
  "roadmaps:edit",
  "roadmaps:edit-any",
  "roadmaps:publish",
  "tags:edit",
  "lists:edit",
  "members:manage",
  "assignments:manage",
  "content:redact",
  "tenant:settings",
]

/**
 * A fixture's name as a UUID that sorts as the name does: its UTF-8 bytes fill the 30
 * free hex digits in order, then zeros, around version 4 and variant `8`. A name is at
 * most 15 bytes, so no two share one.
 */
function uuidOf(name: string): string {
  const bytes = new TextEncoder().encode(name)
  if (bytes.length === 0 || bytes.length > 15) {
    throw new Error(`A fixture's name is 1 to 15 bytes: "${name}"`)
  }
  const free = [...bytes]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .padEnd(30, "0")
  const hex = `${free.slice(0, 12)}4${free.slice(12, 15)}8${free.slice(15)}`
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-")
}

const tagIds = new Map<string, string>()

/**
 * The API's: every fixture held by a UUID of its name, and every tag by its own UUID, the
 * same for the same English name throughout the run.
 */
const API_DATA_SOURCE: ContractDataSource = {
  id: uuidOf,
  tagId: (en) => {
    const known = tagIds.get(en)
    if (known) return known
    const id = `00000000-0000-4000-8000-${String(tagIds.size + 1).padStart(12, "0")}`
    tagIds.set(en, id)
    return id
  },
}

function textOf({ en, cy }: LocalisedText): LocalisedTextResponse {
  return { en, cy: cy === "" ? null : cy }
}

function optionalText(
  text: LocalisedText | null,
): LocalisedTextResponse | null {
  return text && textOf(text)
}

function uuid(id: string | null, what: string): string {
  if (id === null || !UUID.test(id)) {
    throw new Error(`The API holds ${what} by a UUID, not ${String(id)}`)
  }
  return id
}

/** The roadmap as the API lists it, refusing what only a spreadsheet's row holds. */
function roadmapResponse(roadmap: Roadmap): RoadmapResponse {
  if (
    roadmap.outOfStep ||
    roadmap.familyNotListed ||
    JSON.stringify(roadmap.copied) !== JSON.stringify(inStep(roadmap).copied)
  ) {
    throw new Error(`${roadmap.id} is out of step: a spreadsheet's fixture`)
  }
  const { family, familyId, colour, category, categoryId } = roadmap
  if ((family === null) !== (familyId === null) || (familyId && !colour)) {
    throw new Error(`${roadmap.id}'s family is not one the API lists`)
  }
  if ((category === null) !== (categoryId === null)) {
    throw new Error(`${roadmap.id}'s category is not one the API lists`)
  }
  return {
    id: uuid(roadmap.itemsLocation, `${roadmap.id}'s items`),
    slug: roadmap.id,
    shortName: roadmap.id,
    revision: 1,
    title: textOf(roadmap.title),
    published: roadmap.published,
    family:
      family && familyId && colour
        ? { id: familyId, name: textOf(family), colour }
        : null,
    category:
      category && categoryId
        ? { id: categoryId, name: textOf(category) }
        : null,
    statusLabel: optionalText(roadmap.statusLabel),
    productLead: roadmap.productLead,
    lastUpdated: roadmap.lastUpdated,
    vision: optionalText(roadmap.vision),
    serviceDescription: optionalText(roadmap.serviceDescription),
    canEdit: roadmap.canEdit,
    canPublish: roadmap.canPublish,
  }
}

/**
 * A roadmap's items as the API holds them, each placement's numbered from 1 in the
 * fixture's order, refusing what only a spreadsheet's row holds.
 */
function itemResponses(items: readonly RoadmapItem[]): RoadmapItemResponse[] {
  const positions = new Map<string, number>()
  return items.map((each) => {
    const id = uuid(each.id, `the item ${each.title.en}`)
    if (
      each.placement === null ||
      each.writtenHorizon !== null ||
      each.hasWelshTags ||
      each.hasWelshDetails ||
      each.writtenWelshDetails !== null ||
      each.unknownOrganisationCodes.length > 0
    ) {
      throw new Error(`${each.title.en} is a spreadsheet's row`)
    }
    const position = (positions.get(each.placement) ?? 0) + 1
    positions.set(each.placement, position)
    return item({
      id,
      placement: each.placement,
      position,
      title: textOf(each.title),
      description: optionalText(each.description),
      expectedOutcome: optionalText(each.expectedOutcome),
      phase: optionalText(each.phase),
      details:
        each.details.en.length > 0 || each.details.cy.length > 0
          ? {
              en: detailsValue(each.details.en),
              cy:
                each.details.cy.length > 0
                  ? detailsValue(each.details.cy)
                  : null,
            }
          : null,
      tags: each.tags.map((tag) => ({
        id: uuid(tag.id, `the tag ${tag.en}`),
        name: textOf(tag),
      })),
      organisationIds: [...each.organisationIds],
    })
  })
}

/** Where a placement's items come on the page, as the API lists them. */
function pageOrder(placement: string): number {
  return PLACEMENTS.findIndex((each) => each === placement)
}

function respond({ status, json }: FakeAnswer): Response {
  return HttpResponse.json(json as Record<string, unknown>, { status })
}

/**
 * The shared `RoadmapRepository` contract's setup for `ApiRoadmapRepository` (test code
 * only): each repository reads and writes its own tenant of one `FakeRoadmapsApi`, through
 * MSW, as one signed-in person whose role holds every permission. `violations` collects
 * every call the real API would refuse that the editor should never make; the test file
 * asserts it is empty after each test.
 */
export function apiContractSetup(): {
  setup: RoadmapRepositoryContractSetup
  violations: string[]
} {
  const violations: string[] = []
  let tenants = 0

  function repositoryIn(
    tenantSlug: string,
    answer: (request: Request) => Promise<Response>,
  ): ApiRoadmapRepository {
    server.use(
      http.all(`/api/v1/tenants/${tenantSlug}/*`, ({ request }) =>
        answer(request),
      ),
    )
    return new ApiRoadmapRepository({
      http: createApiHttpClient({
        personId: () => PERSON_ID,
        onPersonMismatch: vi.fn(),
        onActivity: vi.fn(),
      }),
      tenantSlug,
    })
  }

  function withRoadmaps(
    roadmaps: readonly Roadmap[],
    items: RoadmapItemsById = {},
    options: ContractOptions = {},
  ): ApiRoadmapRepository {
    const tenantSlug = `contract-${String((tenants += 1))}`
    const fake = new FakeRoadmapsApi(violations)
    fake.roadmaps.set(tenantSlug, roadmaps.map(roadmapResponse))
    fake.families.set(
      tenantSlug,
      (options.families ?? familiesOf(roadmaps)).map(
        ({ id, name, colour }) => ({
          id,
          name: textOf(name),
          colour,
        }),
      ),
    )
    fake.categories.set(
      tenantSlug,
      (options.categories ?? categoriesOf(roadmaps)).map(({ id, name }) => ({
        id,
        name: textOf(name),
      })),
    )
    fake.organisations.set(
      tenantSlug,
      TEST_ORGANISATIONS.map(({ id, name, ...organisation }) => ({
        ...organisation,
        id: API_DATA_SOURCE.id(id),
        name: textOf(name),
      })),
    )
    const tags = new Map<string, FakeTag>()
    for (const roadmap of roadmaps) {
      const held = itemResponses(items[roadmap.id] ?? [])
      for (const { tags: itemTags } of held) {
        for (const tag of itemTags) tags.set(tag.id, tag)
      }
      fake.items.set(
        roadmap.itemsLocation,
        held.sort((a, b) => pageOrder(a.placement) - pageOrder(b.placement)),
      )
    }
    fake.tags.set(tenantSlug, [...tags.values()])
    const session = {
      personId: PERSON_ID,
      memberships: [{ tenantSlug, permissions: EVERY_PERMISSION }],
    }
    return repositoryIn(tenantSlug, async (request) => {
      if (request.method !== "GET" && options.write) {
        return respond(
          options.write.fails === "forbidden"
            ? refusal(403, "authz.forbidden")
            : refusal(401, "auth.unauthenticated"),
        )
      }
      const answered = fake.answer(
        {
          method: request.method,
          path: new URL(request.url).pathname.replace(/^\/api\/v1/, ""),
          header: (name) => request.headers.get(name),
          body: (await request.text()) || null,
        },
        session,
      )
      if (!answered) throw new Error(`${request.url} is not a tenant route`)
      return respond(answered)
    })
  }

  return {
    violations,
    setup: {
      dataSource: API_DATA_SOURCE,
      withRoadmaps,
      failing: () =>
        repositoryIn(`contract-${String((tenants += 1))}`, () =>
          Promise.resolve(respond(refusal(500, "server.internal_error"))),
        ),
    },
  }
}
