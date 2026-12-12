import userEvent from "@testing-library/user-event"

import type { Permission } from "@/domain/auth/api-session"
import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type {
  Lead,
  RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { RoadmapAssignmentsRepository } from "@/domain/assignments/roadmap-assignments-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import {
  assignmentsOf as assignmentsAt,
  createTestAssignmentsRepository,
} from "@/features/assignments/testing/test-assignments"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { renderWithProviders } from "@/test/render-with-providers"

import { createInMemoryRoadmapRepository } from "./in-memory-roadmap-repository"
import { main } from "./roadmap-page"

// Test code only: Product A's page in API mode, in DHCW, with its assigned leads (STY-180,
// STY-168).

const ME = createTestApiSession().personId
export const YOU: Lead = { personId: ME, displayName: "Alex Lead" }
export const CARYS: Lead = { personId: "p-carys", displayName: "Carys Evans" }
export const RHYS: Lead = { personId: "p-rhys", displayName: "Rhys Pritchard" }
export const NIA: Lead = { personId: "p-nia", displayName: "Nia Williams" }
export const OWAIN: Lead = { personId: "p-owain", displayName: "Owain Price" }

/** Where the API keeps Product A: its id there, which the assignments name. */
const PRODUCT_A = { itemsLocation: "c0ffee00-0000-4000-8000-0000000000aa" }

export const LEAD = ["roadmaps:edit", "roadmaps:publish"] as const
export const ADMIN = ["assignments:manage", "roadmaps:edit-any"] as const
export const VIEWER = [] as const
export const READ_ONLY = { canEdit: false, canPublish: false }

/** A read that fails, with its two retries. */
export const FAILED = Array.from({ length: 3 }, () => new AppError("network"))

export function sessionOf(permissions: readonly Permission[]) {
  const session = createTestApiSession()
  return {
    ...session,
    memberships: session.memberships.map((membership) => ({
      ...membership,
      permissions,
    })),
  }
}

export function sessionWith(permissions: readonly Permission[]): AuthState {
  return apiConnected(sessionOf(permissions))
}

/** Product A's `leads`, and who may be assigned. */
export function assignmentsOf(
  leads: readonly Lead[],
  assignableMembers: readonly Lead[] | null = [],
): RoadmapAssignments {
  return assignmentsAt(PRODUCT_A, leads, assignableMembers)
}

/**
 * Product A's page, its assignments read with each of `answers` in turn, the last for
 * good, and its leads' writes answered as `writes` say, else as done.
 */
export async function renderLeadsPage({
  rights = {},
  permissions = LEAD,
  answers,
  writes,
  language,
  authState = sessionWith(permissions),
}: {
  rights?: Partial<Pick<Roadmap, "canEdit" | "canPublish">>
  permissions?: readonly Permission[]
  answers: (RoadmapAssignments | AppError | Promise<RoadmapAssignments>)[]
  writes?: Partial<
    Pick<RoadmapAssignmentsRepository, "assignLead" | "unassignLead">
  >
  language?: Language
  authState?: AuthState
}) {
  const user = userEvent.setup()
  const roadmapRepository = createInMemoryRoadmapRepository(
    [
      createTestRoadmap("producta", "Product A roadmap", {
        ...PRODUCT_A,
        productLead: "Citizen Services team",
        ...rights,
      }),
    ],
    { producta: [createTestRoadmapItem("First now", { id: "item-1" })] },
  )
  const { repository, listAssignments, assignLead, unassignLead } =
    createTestAssignmentsRepository(answers, writes)
  const rendered = await renderWithProviders({
    path: "/dhcw/roadmaps/producta",
    authMode: "api",
    authState,
    repository: roadmapRepository,
    assignmentsRepositoryFor: (tenantSlug) =>
      tenantSlug === "dhcw" ? repository : null,
    ...(language ? { language } : {}),
  })
  await main().findByRole("heading", { level: 1, name: "Product A roadmap" })
  return {
    user,
    listAssignments,
    assignLead,
    unassignLead,
    roadmapRepository,
    ...rendered,
  }
}

/** The line under the facts naming the leads, once read. */
export function findLeadsLine(text: RegExp | string) {
  return main().findByText(
    (_, element) =>
      element?.tagName === "P" &&
      (typeof text === "string"
        ? element.textContent === text
        : text.test(element.textContent)),
  )
}
