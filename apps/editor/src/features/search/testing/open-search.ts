import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Member } from "@/domain/members/member"
import type {
  ItemsAtRevision,
  OrganisationItemsRepository,
} from "@/domain/roadmap/organisation-items-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import {
  createTestMember,
  createTestMembersRepository,
  ROLES,
} from "@/features/members/testing/test-members"
import { createTestAssignmentsRepository } from "@/features/assignments/testing/test-assignments"
import {
  createInMemoryRoadmapRepository,
  type InMemoryRoadmapRepositoryOptions,
} from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { renderWithProviders } from "@/test/render-with-providers"

// An organisation to search, in API mode (test code only).

export const main = () => within(screen.getByRole("main"))
export const banner = () => within(screen.getByRole("banner"))

/** The header's box, or the one its button opens. */
export const headerBox = () =>
  screen.getByRole("combobox", { name: "Search roadmaps, items and people" })

/** The list under that box: what each row says. */
export const rows = () =>
  screen.queryAllByRole("option").map(({ textContent }) => textContent)

/** One of those rows, by what its name holds. */
export const row = (name: RegExp) => screen.findByRole("option", { name })

export const item = (
  title: string,
  at: number,
  overrides: Partial<RoadmapItem> = {},
): RoadmapItem => ({
  ...createTestRoadmapItem(title, {
    id: `0190f1c2-0000-7000-8000-0000000000a${String(at)}`,
  }),
  ...overrides,
})

// The reader leads neither, and can edit neither, so the two reads agree.
export const APP = createTestRoadmap("app", "NHS Wales App", {
  savedRevision: 1,
  canEdit: false,
})
export const BOOKING: Roadmap = createTestRoadmap(
  "booking",
  "Outpatient booking",
  {
    title: { en: "Outpatient booking", cy: "Trefnu apwyntiadau" },
    serviceDescription: { en: "Sends letters to patients", cy: "" },
    published: false,
    savedRevision: 1,
    canEdit: false,
  },
)
export const LETTERS = item("Hospital letters", 1, { placement: "later" })
export const TEXTS = item("Text reminders", 2, {
  placement: "not-doing",
  description: { en: "In place of letters", cy: "" },
})
export const SIAN = createTestMember("Siân Letters", { role: ROLES.viewer })

interface OpenSearchOptions {
  path?: string
  roadmaps?: Roadmap[]
  /** Each roadmap's items, as the repository answers them, by its `itemsLocation`. */
  items?: Record<string, RoadmapItem[]>
  members?: () => Promise<Member[]>
  assignments?: Parameters<typeof createTestAssignmentsRepository>[0]
  listAllItems?: OrganisationItemsRepository["listAllItems"]
  listItemsOf?: OrganisationItemsRepository["listItemsOf"]
  /** What the organisation's lists hold. */
  lists?: InMemoryRoadmapRepositoryOptions
  render?: Partial<Parameters<typeof renderWithProviders>[0]>
}

/** Renders the editor at `path`, over reads the test can change and count. */
export async function openSearch({
  path = "/dhcw/search?q=letters",
  roadmaps = [APP, BOOKING],
  items = { app: [LETTERS, TEXTS] },
  members = () => Promise.resolve([SIAN]),
  assignments = [
    {
      assignments: [
        {
          roadmapLocation: BOOKING.itemsLocation,
          personId: SIAN.personId,
          displayName: SIAN.displayName,
        },
      ],
      assignableMembers: null,
    },
  ],
  listAllItems,
  listItemsOf,
  lists = {},
  render = {},
}: OpenSearchOptions = {}) {
  const listed = { roadmaps, items }
  const itemsOf = (location: string): ItemsAtRevision => ({
    revision:
      listed.roadmaps.find(({ itemsLocation }) => itemsLocation === location)
        ?.savedRevision ?? 1,
    items: listed.items[location] ?? [],
  })
  const reads = {
    roadmaps: vi.fn(() => Promise.resolve([...listed.roadmaps])),
    all: vi.fn<OrganisationItemsRepository["listAllItems"]>(
      listAllItems ??
        (() =>
          Promise.resolve(
            new Map(
              listed.roadmaps.map(({ itemsLocation }) => [
                itemsLocation,
                itemsOf(itemsLocation),
              ]),
            ),
          )),
    ),
    one: vi.fn<OrganisationItemsRepository["listItemsOf"]>(
      listItemsOf ?? ((location) => Promise.resolve(itemsOf(location))),
    ),
  }
  const repository = createInMemoryRoadmapRepository(roadmaps, items, lists)
  repository.listRoadmaps = reads.roadmaps
  const membersRepository = createTestMembersRepository(members)
  const assignmentsRepository = createTestAssignmentsRepository(assignments)
  const itemsRepository = { listAllItems: reads.all, listItemsOf: reads.one }
  const rendered = await renderWithProviders({
    path,
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    membersRepositoryFor: (slug) => (slug === null ? null : membersRepository),
    assignmentsRepositoryFor: (slug) =>
      slug === null ? null : assignmentsRepository.repository,
    organisationItemsRepositoryFor: (slug) =>
      slug === null ? null : itemsRepository,
    ...render,
  })
  return {
    ...rendered,
    repository,
    user: userEvent.setup(),
    reads,
    /** What the reads answer from now on. */
    setListed: (next: Partial<typeof listed>) => {
      Object.assign(listed, next)
    },
    search: (words: string) =>
      act(() =>
        rendered.router.navigate({
          to: "/$tenantSlug/search",
          params: { tenantSlug: "dhcw" },
          search: { q: words },
        }),
      ),
    address: () => rendered.router.state.location,
  }
}

/** The results on screen: each heading, then its results' titles. */
export const results = () =>
  main()
    .queryAllByRole("heading")
    .filter(({ tagName }) => tagName !== "H1")
    .map(({ textContent }) => textContent)

/** The result with this title. */
export const resultOf = (title: string) => {
  const card = main().getByRole("heading", { level: 3, name: title })
  return within(card.closest("li") ?? card)
}

/** The parts marked as found in `within`. */
export const marked = (element: HTMLElement) =>
  [...element.querySelectorAll("[data-slot=found]")].map(
    ({ textContent }) => textContent,
  )
