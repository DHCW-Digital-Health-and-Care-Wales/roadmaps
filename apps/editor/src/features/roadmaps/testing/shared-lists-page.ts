import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { expect } from "vitest"

import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { TenantListsAdminRepository } from "@/domain/roadmap/tenant-lists-admin-repository"
import { TESTS_SCANS_AND_RESULTS } from "@/domain/roadmap/testing/test-lists"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { renderWithProviders } from "@/test/render-with-providers"

import type { InMemoryRoadmapRepository } from "./in-memory-roadmap-repository"

// What the suites of the shared lists page's Categories and Organisations tabs share, in
// API mode (test code only).

const membership =
  createTestApiSession().memberships[0] ?? expect.fail("No DHCW membership")

/** A member of DHCW, and of Cwm Aur, with `permissions`. */
function sessionWith(permissions: TenantMembership["permissions"]): ApiSession {
  return createTestApiSession({
    memberships: ["dhcw", "cwm-aur"].map((tenantSlug) => ({
      ...membership,
      tenantId: `id-of-${tenantSlug}`,
      tenantSlug,
      permissions,
    })),
  })
}
export const ADMIN = sessionWith(["roadmaps:create", "lists:edit", "tags:edit"])
export const PRODUCT_LEAD = sessionWith(["roadmaps:create", "roadmaps:edit"])
export const VIEWER = sessionWith([])

export const [PHW, NATIONAL, SWANSEA] = ["phw", "national", "sbuhb"].map(
  (id) =>
    TEST_ORGANISATIONS.find((each) => each.id === id) ??
    expect.fail(`No ${id}`),
) as [Organisation, Organisation, Organisation]

/** A roadmap in Tests, Scans & Results, kept under a UUID that its slug doesn't give away. */
function roadmap(id: string, title: string, published: boolean) {
  return createTestRoadmap(id, title, {
    itemsLocation: `uuid-of-${id}`,
    published,
    categoryId: TESTS_SCANS_AND_RESULTS.id,
    category: TESTS_SCANS_AND_RESULTS.name,
  })
}
export const ROADMAPS = [
  roadmap("winter", "Winter Pressures", true),
  roadmap("audit", "Audit", false),
]
const forPhw = (title: string) =>
  createTestRoadmapItem(title, { organisationIds: [PHW.id] })
/** Three items for Public Health Wales, two of them on the published roadmap. */
export const ITEMS = {
  winter: [
    forPhw("Flu clinics"),
    forPhw("Vaccines"),
    createTestRoadmapItem("Beds"),
  ],
  audit: [forPhw("Survey")],
}

export function main() {
  return within(screen.getByRole("main"))
}

/** A table's cells as read, a row each, its header first. */
export function rows() {
  return main()
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent))
}

/** The page's own notice, once the panel or dialog, which hides the page, has closed. */
export async function findNotice(role: "status" | "alert") {
  return within(await screen.findByRole("main")).findByRole(role)
}

const TABS = {
  Categories: /^Categor/,
  Organisations: /^(Organisations|Sefydliadau)/,
}

/** The page at one of its tabs, by default for an Admin, whose writes go to `listsAdmin`. */
export async function renderSharedLists(
  tab: keyof typeof TABS,
  {
    repository,
    listsAdmin,
    session = ADMIN,
    language = "en",
  }: {
    repository: InMemoryRoadmapRepository
    listsAdmin: TenantListsAdminRepository
    session?: ApiSession | undefined
    language?: "en" | "cy" | undefined
  },
) {
  const user = userEvent.setup()
  const rendered = await renderWithProviders({
    authMode: "api",
    authState: apiConnected(session),
    path: "/dhcw/families",
    repository,
    listsAdminRepositoryFor: () => listsAdmin,
    language,
  })
  await user.click(await main().findByRole("tab", { name: TABS[tab] }))
  return { ...rendered, user }
}
