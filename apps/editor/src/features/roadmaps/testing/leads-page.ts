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

export interface LeadsPageFixtureOptions {
  rights?: Partial<Pick<Roadmap, "canEdit" | "canPublish">>
  permissions?: readonly Permission[]
  answers: (RoadmapAssignments | AppError | Promise<RoadmapAssignments>)[]
  writes?: Partial<
    Pick<RoadmapAssignmentsRepository, "assignLead" | "unassignLead">
  >
  language?: Language
  authState?: AuthState
}

/**
 * Builds the in-memory roadmap and assignments repositories plus provider options for
 * Product A's page in DHCW, ready to pass to the Svelte app test renderer.
 */
export function createLeadsPageFixture({
  rights = {},
  permissions = LEAD,
  answers,
  writes,
  language,
  authState = sessionWith(permissions),
}: LeadsPageFixtureOptions) {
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
  return {
    roadmapRepository,
    listAssignments,
    assignLead,
    unassignLead,
    renderOptions: {
      url: "/dhcw/roadmaps/producta",
      routeId: "/[tenantSlug]/roadmaps/[roadmapId]",
      params: { tenantSlug: "dhcw", roadmapId: "producta" },
      authMode: "api" as const,
      authState,
      repository: roadmapRepository,
      assignmentsRepositoryFor: (tenantSlug: string | null) =>
        tenantSlug === "dhcw" ? repository : null,
      ...(language ? { language } : {}),
    },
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
