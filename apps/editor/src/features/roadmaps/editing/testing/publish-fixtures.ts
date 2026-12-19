import { createTestApiSession } from "@/domain/auth/testing/test-api-session"
import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { MEDICINES_AND_DIAGNOSTICS } from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")

export const twoTenantSession = createTestApiSession({
  memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
})

/** A roadmap with the same id in both tenants. */
export const publishTestRoadmap = createTestRoadmap(
  "producta",
  "Product A roadmap",
)

export const PUBLISH_TEST_CHANGES: RoadmapChanges = {
  ...NO_CHANGES,
  roadmap: {
    title: { base: "Product A roadmap", value: "Product A" },
    familyId: { base: "", value: MEDICINES_AND_DIAGNOSTICS.id },
  },
}
